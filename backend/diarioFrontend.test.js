const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { createDiarySync } = require('./frontend/js/diarySync.js');

const DIARIO_PATH = path.join(__dirname, 'frontend', 'js', 'diario.js');
const ENTRADA_LECTURA = {
    _id: 'eco-1',
    title: 'Título leído',
    text: 'Texto leído en el historial',
    createdAt: '2026-05-01T10:00:00.000Z',
    vinyl: { _id: 'vinilo-leido', title: 'Disco leído', artist: 'Artista leído' }
};
const OTRA_ENTRADA = {
    _id: 'eco-2',
    title: 'Otro eco',
    text: 'Otro texto',
    createdAt: '2026-05-02T10:00:00.000Z'
};

class ClassList {
    constructor() { this.names = new Set(); }
    add(...names) { names.forEach((name) => this.names.add(name)); }
    remove(...names) { names.forEach((name) => this.names.delete(name)); }
    toggle(name, force) {
        const active = force === undefined ? !this.names.has(name) : Boolean(force);
        this.names[active ? 'add' : 'delete'](name);
        return active;
    }
}

const emitir = (listeners, type, event) => {
    let result;
    (listeners[type] || []).forEach((listener) => {
        const outcome = listener(event);
        if (outcome !== undefined) result = outcome;
    });
    return result;
};

class FakeElement {
    constructor() {
        this.className = '';
        this.classList = new ClassList();
        this.dataset = {};
        this.children = [];
        this.listeners = {};
        this.value = '';
    }
    setAttribute() {}
    append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
    appendChild(node) { this.children.push(node); return node; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    addEventListener(type, callback) { (this.listeners[type] = this.listeners[type] || []).push(callback); }
    focus() {}
    querySelectorAll(selector) {
        const found = [];
        const visit = (element) => element.children.forEach((child) => {
            if (child.className.split(' ').includes(selector.slice(1))) found.push(child);
            visit(child);
        });
        visit(this);
        return found;
    }
    dispatch(type, event = {}) { return emitir(this.listeners, type, event); }
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const crearPickerMock = () => {
    let selected = null;
    return {
        getValue: jest.fn(() => selected),
        getVinyl: jest.fn(() => (selected ? { _id: selected, title: 'Disco', artist: 'Artista' } : null)),
        setValue: jest.fn((value) => { selected = (value && value._id) || value || null; }),
        clear: jest.fn(() => { selected = null; })
    };
};
const IDS = [
    'diaryForm', 'diaryTitle', 'diaryText', 'saveEntryBtn', 'diaryStatus',
    'entriesList', 'editorView', 'readingView', 'readingDate', 'readingTitle',
    'readingContent', 'backToEditorBtn', 'deleteReadingBtn', 'readingVinyl',
    'diaryVinylPicker', 'syncNotice', 'syncMessage', 'syncAction'
];

// Lo que diaryOutbox.js guarda en IndexedDB, en memoria. Tiene su propia prueba.
const crearBandeja = ({ pendientes = [], borrador = null, disponible = true } = {}) => {
    const cola = new Map(pendientes.map((eco) => [eco.clientRequestId, eco]));
    const siDisponible = (accion) => jest.fn(async (...args) => {
        if (!disponible) throw new Error('IndexedDB no está disponible');
        return accion(...args);
    });
    return {
        cola,
        leerBorrador: () => borrador,
        addPending: siDisponible((eco) => { cola.set(eco.clientRequestId, eco); }),
        removePending: siDisponible((id) => { cola.delete(id); }),
        listPending: siDisponible(() => [...cola.values()]),
        saveDraft: siDisponible((_cuenta, nuevo) => { borrador = nuevo; }),
        loadDraft: siDisponible(() => borrador),
        removeDraft: siDisponible(() => { borrador = null; })
    };
};

const crearDocumento = () => {
    const elements = {};
    IDS.forEach((id) => { elements[id] = new FakeElement(); });
    elements.readingView.hidden = true;

    const listeners = {};
    const document = {
        getElementById: (id) => elements[id] || null,
        createElement: () => new FakeElement(),
        createDocumentFragment: () => new FakeElement(),
        addEventListener: (type, callback) => {
            (listeners[type] = listeners[type] || []).push(callback);
        },
        dispatch: (type, event = {}) => emitir(listeners, type, event)
    };
    return { document, elements };
};

const FUENTE_DIARIO = fs.readFileSync(DIARIO_PATH, 'utf8');

// `vm` no admite `import`, así que se quitan enteros, ocupen una línea o varias. El patrón exige la
// sintaxis completa para que uno mal escrito no arrastre el código que le sigue.
const NOMBRES = String.raw`(?:\{[\w$\s,]*\}|\*\s*as\s+[\w$]+)`;
const IMPORT = new RegExp(
    String.raw`^[^\S\n]*import\b\s*(?:(?:[\w$]+|(?:[\w$]+\s*,\s*)?${NOMBRES})\s*from\s*)?(['"])[^'"\n]+\1[^\S\n]*;?[^\S\n]*$`,
    'gm'
);

const quitarImports = (codigo) => {
    // Se conservan los saltos de línea para que los errores señalen la línea real de diario.js.
    const resultado = codigo.replace(IMPORT, (texto) => texto.replace(/[^\n]/g, ''));
    const resto = resultado.match(/^[^\S\n]*import\b(?!\s*[.(]).*$/m);
    if (resto) {
        throw new Error(`La prueba no sabe quitar este import de diario.js: ${resto[0].trim()}`);
    }
    return resultado;
};

const cargarDiario = ({ entries = [], apiOverrides = {}, fuente = FUENTE_DIARIO, bandeja = crearBandeja(), conexion = true } = {}) => {
    const { document, elements } = crearDocumento();
    const picker = crearPickerMock();
    let stored = entries.map((entry) => ({ ...entry }));

    const api = {
        checkSession: jest.fn().mockResolvedValue(true),
        listarDiario: jest.fn(() => Promise.resolve(stored.map((entry) => ({ ...entry })))),
        crearEntradaDiario: jest.fn().mockResolvedValue({ _id: 'nuevo-eco' }),
        logout: jest.fn().mockResolvedValue(true),
        eliminarEntradaDiario: jest.fn((id) => {
            stored = stored.filter((entry) => String(entry._id) !== String(id));
            return Promise.resolve({});
        }),
        ...apiOverrides
    };

    const appendMiniVinyl = jest.fn();
    const cerrarSesion = jest.fn();
    const navigator = { onLine: conexion };
    const listeners = {};
    const window = {
        confirm: jest.fn(() => true),
        location: { href: 'diario.html' },
        addEventListener: (type, callback) => { (listeners[type] = listeners[type] || []).push(callback); }
    };
    const context = {
        api, createVinylPicker: jest.fn(() => picker), appendMiniVinyl, document, window, navigator, crypto,
        diaryOutbox: bandeja, createDiarySync, cerrarSesion, obtenerUsuarioActual: () => ({ email: 'ana@uclm.es', rol: 'usuario' }),
        setTimeout: jest.fn(() => 1), clearTimeout: jest.fn(), Intl
    };

    vm.runInNewContext(quitarImports(fuente), context, { filename: DIARIO_PATH });

    return {
        elements, picker, api, appendMiniVinyl, bandeja, window, cerrarSesion,
        cambiarConexion: async (disponible) => {
            navigator.onLine = disponible;
            await emitir(listeners, disponible ? 'online' : 'offline', {});
        },
        guardar: () => elements.diaryForm.dispatch('submit', { preventDefault: jest.fn() }),
        aviso: () => (elements.syncNotice.hidden ? null : elements.syncMessage.textContent),
        pulsarAviso: () => elements.syncAction.dispatch('click', {}),
        lista: () => elements.entriesList.children.map((item) => (
            item.querySelectorAll('.entry-label').concat(item.querySelectorAll('.entry-tag')).map(({ textContent }) => textContent).join(' | ') || item.textContent
        )),
        initialize: () => document.dispatch('DOMContentLoaded'),
        abrirEntrada: (index = 0) => {
            const boton = elements.entriesList.querySelectorAll('.entry-open')[index];
            if (!boton) throw new Error('No se encontró la entrada que abrir en el historial');
            return boton.dispatch('click', {});
        }
    };
};

const preparar = async (opciones) => {
    const harness = cargarDiario(opciones);
    await harness.initialize();
    return harness;
};
const BORRADOR = { title: 'Borrador propio', text: 'Texto propio', vinylId: 'vinilo-propio' };
const rellenarBorrador = (harness, datos = BORRADOR) => {
    harness.elements.diaryTitle.value = datos.title;
    harness.elements.diaryText.value = datos.text;
    harness.picker.setValue(datos.vinylId);
};
const expectBorrador = (harness, datos = BORRADOR) => {
    expect(harness.elements.diaryTitle.value).toBe(datos.title);
    expect(harness.elements.diaryText.value).toBe(datos.text);
    expect(harness.picker.getValue()).toBe(datos.vinylId);
};

describe('diario frontend: conservar el borrador al navegar', () => {
    test('conserva título, texto y vinilo al volver del historial al editor', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA] });
        rellenarBorrador(harness);
        harness.abrirEntrada();
        expect(harness.elements.readingView.hidden).toBe(false);
        expect(harness.elements.editorView.hidden).toBe(true);
        harness.elements.backToEditorBtn.dispatch('click', {});
        expect(harness.elements.editorView.hidden).toBe(false);
        expect(harness.elements.readingView.hidden).toBe(true);
        expectBorrador(harness);
    });
    test('conserva el borrador tras varias visitas al historial', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA] });
        rellenarBorrador(harness);
        for (let visita = 0; visita < 3; visita += 1) {
            harness.abrirEntrada();
            harness.elements.backToEditorBtn.dispatch('click', {});
            expectBorrador(harness);
        }
    });
    test('volver al editor por eliminar la entrada leída conserva el borrador', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA, OTRA_ENTRADA] });
        rellenarBorrador(harness);
        harness.abrirEntrada();
        expect(harness.elements.readingView.hidden).toBe(false);
        harness.elements.deleteReadingBtn.dispatch('click', {});
        await tick();
        expect(harness.api.eliminarEntradaDiario).toHaveBeenCalledWith('eco-1');
        expect(harness.elements.readingView.hidden).toBe(true);
        expect(harness.elements.editorView.hidden).toBe(false);
        expectBorrador(harness);
    });
    test('leer una entrada con vinilo no contamina el vinilo del editor', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA] });
        rellenarBorrador(harness);
        harness.abrirEntrada();
        expect(harness.picker.getValue()).toBe('vinilo-propio');
        expect(harness.appendMiniVinyl).toHaveBeenCalledWith(harness.elements.readingVinyl, ENTRADA_LECTURA);
    });
    test('leer una entrada no rellena un editor vacío con sus datos', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA] });
        harness.abrirEntrada();
        expect(harness.elements.diaryTitle.value).toBe('');
        expect(harness.elements.diaryText.value).toBe('');
        expect(harness.picker.getValue()).toBeNull();
        harness.elements.backToEditorBtn.dispatch('click', {});
        expect(harness.elements.diaryTitle.value).toBe('');
        expect(harness.elements.diaryText.value).toBe('');
        expect(harness.picker.getValue()).toBeNull();
    });
});

describe('diario frontend: guardar el eco', () => {
    test('al guardar con éxito envía el borrador original y limpia los tres campos', async () => {
        const harness = await preparar();
        rellenarBorrador(harness, {
            title: '  Mi título  ',
            text: '  Mi texto  ',
            vinylId: 'vinilo-guardado'
        });
        const event = { preventDefault: jest.fn() };
        await harness.elements.diaryForm.dispatch('submit', event);
        expect(event.preventDefault).toHaveBeenCalled();
        expect(harness.api.crearEntradaDiario).toHaveBeenCalledWith('Mi texto', 'Mi título', 'vinilo-guardado', {
            clientRequestId: expect.stringMatching(/^[A-Za-z0-9-]{16,64}$/)
        });
        expect(harness.elements.diaryTitle.value).toBe('');
        expect(harness.elements.diaryText.value).toBe('');
        expect(harness.picker.getValue()).toBeNull();
    });
    test('si la API falla y el dispositivo no puede guardar, conserva título, texto y vinilo', async () => {
        const harness = await preparar({
            bandeja: crearBandeja({ disponible: false }),
            apiOverrides: {
                crearEntradaDiario: jest.fn().mockRejectedValue(new Error('Fallo de red'))
            }
        });
        rellenarBorrador(harness);
        await harness.elements.diaryForm.dispatch('submit', { preventDefault: jest.fn() });
        expect(harness.api.crearEntradaDiario).toHaveBeenCalledTimes(1);
        expectBorrador(harness);
    });
    test('la validación inválida no consume el borrador', async () => {
        const harness = await preparar();
        const datos = { title: 'a'.repeat(51), text: 'Texto válido', vinylId: 'vinilo-sin-consumir' };
        rellenarBorrador(harness, datos);
        await harness.elements.diaryForm.dispatch('submit', { preventDefault: jest.fn() });
        expect(harness.api.crearEntradaDiario).not.toHaveBeenCalled();
        expectBorrador(harness, datos);
    });
});

const httpError = (status, message = `Estado ${status}`) => Object.assign(new Error(message), { status });
const PENDIENTE = {
    clientRequestId: 'eco-sin-enviar-01', owner: 'ana@uclm.es', text: 'Escrito en el tren', title: '', vinylId: null, vinyl: null,
    writtenAt: '2026-12-20T08:30:00.000Z'
};

describe('diario frontend: sin conexión', () => {
    test('el eco se queda en el dispositivo y se envía una sola vez al volver la red', async () => {
        const harness = await preparar({ entries: [ENTRADA_LECTURA] });
        await harness.cambiarConexion(false);
        rellenarBorrador(harness, { title: '', text: 'Sin cobertura', vinylId: null });
        await harness.guardar();

        expect(harness.api.crearEntradaDiario).not.toHaveBeenCalled();
        expect(harness.elements.diaryText.value).toBe('');
        expect(harness.aviso()).toBe('Sin conexión. Lo que guardes se queda en este dispositivo. 1 eco pendiente de sincronizar.');
        expect(harness.lista()).toEqual(['Sin cobertura | Pendiente de sincronizar', 'Título leído']);

        await harness.cambiarConexion(true);
        expect(harness.api.crearEntradaDiario).toHaveBeenCalledTimes(1);
        const [texto, , , envio] = harness.api.crearEntradaDiario.mock.calls[0];
        expect([texto, Object.keys(envio)]).toEqual(['Sin cobertura', ['clientRequestId', 'writtenAt']]);
        expect(harness.aviso()).toBeNull();
        expect(harness.elements.diaryStatus.textContent).toBe('Eco sincronizado.');
        expect(harness.bandeja.cola.size).toBe(0);
    });

    test('abierto sin conexión enseña lo pendiente, recupera el borrador y no hace peticiones', async () => {
        const borrador = { text: 'A medias', title: 'Título', vinyl: { _id: 'vinilo-1' } };
        const harness = await preparar({ conexion: false, bandeja: crearBandeja({ pendientes: [PENDIENTE], borrador }) });

        expect(harness.lista()).toEqual(['Escrito en el tren | Pendiente de sincronizar', 'Los ecos que ya guardaste volverán a verse cuando haya conexión.']);
        expectBorrador(harness, { title: 'Título', text: 'A medias', vinylId: 'vinilo-1' });
        expect(harness.api.checkSession).not.toHaveBeenCalled();
        expect(harness.api.listarDiario).not.toHaveBeenCalled();
    });

    test('al abrir con conexión envía lo que quedó pendiente', async () => {
        const harness = await preparar({ bandeja: crearBandeja({ pendientes: [PENDIENTE] }) });

        expect(harness.api.crearEntradaDiario).toHaveBeenCalledWith('Escrito en el tren', '', null, {
            clientRequestId: PENDIENTE.clientRequestId, writtenAt: PENDIENTE.writtenAt
        });
        expect(harness.aviso()).toBeNull();
    });

    test('«Sincronizar ahora» repite también lo que el servidor rechazó, con el motivo a la vista', async () => {
        const harness = await preparar({
            bandeja: crearBandeja({ pendientes: [PENDIENTE] }),
            apiOverrides: { crearEntradaDiario: jest.fn().mockRejectedValueOnce(httpError(400, 'El vinilo no existe')).mockResolvedValue({ _id: 'nuevo-eco' }) }
        });
        expect(harness.lista()).toEqual(['Escrito en el tren | No se pudo enviar: El vinilo no existe']);
        expect([harness.aviso(), harness.elements.syncAction.textContent]).toEqual(['1 eco pendiente de sincronizar.', 'Sincronizar ahora']);

        await harness.pulsarAviso();
        await tick();
        expect(harness.bandeja.cola.size).toBe(0);
    });

    test('si el navegador cree que hay red y no la hay, lo dice y ofrece reintentar', async () => {
        const harness = await preparar({ apiOverrides: { listarDiario: jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) } });

        expect(harness.aviso()).toContain('Sin conexión.');
        expect(harness.elements.syncAction.textContent).toBe('Reintentar');
    });

    test('leer y borrar un eco pendiente no llama a la API', async () => {
        const harness = await preparar({ conexion: false, bandeja: crearBandeja({ pendientes: [PENDIENTE] }) });
        harness.abrirEntrada();
        expect(harness.elements.readingContent.textContent).toBe('Escrito en el tren');
        expect(harness.elements.readingDate.textContent).toContain('Pendiente de sincronizar');

        await harness.elements.deleteReadingBtn.dispatch('click', {});
        await tick();
        expect(harness.window.confirm).toHaveBeenCalled();
        expect(harness.api.eliminarEntradaDiario).not.toHaveBeenCalled();
        expect(harness.bandeja.cola.size).toBe(0);
    });
});

describe('diario frontend: sesión caducada', () => {
    test('al guardar no sale de la página: el eco queda pendiente hasta que se vuelva a entrar', async () => {
        const harness = await preparar({ apiOverrides: { crearEntradaDiario: jest.fn().mockRejectedValue(httpError(401)) } });
        rellenarBorrador(harness);
        await harness.guardar();

        expect(harness.lista()[0]).toBe('Borrador propio | Pendiente de sincronizar');
        expect(harness.aviso()).toContain('Tu sesión ha caducado.');
        expect(harness.elements.syncAction.textContent).toBe('Iniciar sesión');
        expect(harness.cerrarSesion).not.toHaveBeenCalled();

        harness.elements.diaryText.value = 'Otro texto a medias';
        await harness.pulsarAviso();
        await tick();
        expect(harness.cerrarSesion).toHaveBeenCalledTimes(1);
        expect(harness.bandeja.leerBorrador()).toMatchObject({ text: 'Otro texto a medias' });
        expect(harness.bandeja.cola.size).toBe(1);
    });

    test('si caduca al leer la lista, lo escrito en el editor sigue en pantalla', async () => {
        const harness = await preparar({ apiOverrides: { eliminarEntradaDiario: jest.fn().mockRejectedValue(httpError(401)) }, entries: [ENTRADA_LECTURA] });
        rellenarBorrador(harness);
        harness.abrirEntrada();
        await harness.elements.deleteReadingBtn.dispatch('click', {});
        await tick();

        expect(harness.aviso()).toContain('Tu sesión ha caducado.');
        expectBorrador(harness);
    });
});

describe('diario frontend: borradores', () => {
    test('un texto rechazado vuelve al editor y sigue como borrador', async () => {
        const harness = await preparar({ apiOverrides: { crearEntradaDiario: jest.fn().mockRejectedValue(httpError(400, 'El texto es demasiado largo')) } });
        rellenarBorrador(harness);
        await harness.guardar();

        expectBorrador(harness);
        expect(harness.elements.diaryStatus.textContent).toBe('El texto es demasiado largo');
        expect([harness.bandeja.cola.size, harness.bandeja.leerBorrador().text]).toEqual([0, 'Texto propio']);
    });

    test('al cerrar sesión se guarda antes lo último escrito, para que el aviso lo cuente', async () => {
        const harness = await preparar();
        rellenarBorrador(harness);
        await harness.window.ejecutarLogout();

        expect(harness.bandeja.leerBorrador()).toMatchObject({ text: 'Texto propio' });
        expect(harness.api.logout).toHaveBeenCalledTimes(1);
    });
});

describe('diario frontend: imports que quita la prueba', () => {
    test.each([
        ['en una línea', "import { api } from './api.js';"],
        ['en varias líneas', "import {\n    api,\n    otra as alias\n} from './api.js';"],
        ['en varias líneas con saltos de Windows', "import {\r\n    api\r\n} from './api.js';\r"],
        ['por defecto y con nombre', "import api, {\n    otra\n} from './api.js';"],
        ['de todo el módulo', "import * as api from './api.js';"],
        ['sin nombres', "import './api.js';"],
        ['sin punto y coma', "import { api } from './api.js'"]
    ])('quita un import %s y deja el resto en su línea', (_caso, texto) => {
        const saltos = texto.split('\n').length;

        expect(quitarImports(`${texto}\nconst valor = 1;`)).toBe(`${'\n'.repeat(saltos)}const valor = 1;`);
    });

    test('el Diario funciona igual con sus imports repartidos en varias líneas', async () => {
        const fuente = FUENTE_DIARIO.replace(/^import \{ (.+?) \} from/gm, 'import {\n    $1\n} from');
        expect(fuente).not.toBe(FUENTE_DIARIO);

        const harness = await preparar({ entries: [ENTRADA_LECTURA], fuente });
        rellenarBorrador(harness);
        harness.abrirEntrada();
        harness.elements.backToEditorBtn.dispatch('click', {});

        expectBorrador(harness);
    });

    test.each([
        ['sin cerrar la llave', "import {\n    api\nfrom './api.js';"],
        ['sin el archivo', 'import { api };'],
        ['con la ruta sin cerrar', "import { api } from './api.js;"],
        ['con una sintaxis que el patrón no conoce', "import { api /* cliente */ } from './api.js';"]
    ])('un import %s falla con un mensaje claro', (_caso, texto) => {
        expect(() => cargarDiario({ fuente: `${texto}\n${FUENTE_DIARIO}` }))
            .toThrow(/^La prueba no sabe quitar este import de diario\.js: import \{/);
    });
});
