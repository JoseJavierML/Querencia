// El Mapa: procedencia de los discos y línea temporal. Pinta lo que recibe y avisa de lo que se elige;
// los filtros los guarda y aplica archivo.js, que es quien pinta la galería.
import { decadeOf, UNPLACED, WITHOUT_YEAR } from './archivoCatalog.js';
import { el, plural } from './dom.js';
import { createSpainMap, MAP_HEIGHT, MAP_WIDTH, toMapPoint } from './spainMap.js';

// Donde el nombre bajo el punto quedaría tapado por el de al lado.
const NAME_SIDES = { cadiz: 'left', cordoba: 'top', jaen: 'top', madrid: 'top' };

const discsLabel = (count) => plural(count, 'disco', 'discos');

export const describeDecade = (decade) => (decade === WITHOUT_YEAR ? 'Sin fecha' : `Década de ${decade}`);

/** «nació en San Fernando», «grupo formado en Madrid»… solo con lo que dice la fuente. */
export const describeOrigin = ({ municipio, vinculo }, { nombre, extranjero }) => {
    const place = municipio || (extranjero ? nombre : `la provincia de ${nombre}`);
    return vinculo === 'formacion' ? `grupo formado en ${place}` : `nació en ${place}`;
};

const countBy = (discs, keysOf) => {
    const totals = new Map();
    discs.forEach((disc) => keysOf(disc).forEach((key) => totals.set(key, (totals.get(key) || 0) + 1)));
    return totals;
};

const territoriesOf = (disc) => (disc.territories.length > 0 ? disc.territories : [UNPLACED]);

export const createArchiveMap = ({ stage, select, timeline, detail, note, onTerritory, onDecade }) => {
    let data = null;
    let pins = new Map();
    let options = new Map();
    let decades = new Map();
    let years = new Map();

    const buildPins = () => {
        pins = new Map(data.territorios.filter(({ lat }) => lat !== null).map((territory) => {
            const { x, y } = toMapPoint(territory.lon, territory.lat);
            const pin = el(
                'button',
                { type: 'button', className: 'map-pin', dataset: { territory: territory.id, name: NAME_SIDES[territory.id] || 'bottom' } },
                el('span', { className: 'map-pin-count' }),
                el('span', { className: 'map-pin-name', text: territory.nombre })
            );
            pin.style.left = `${(x / MAP_WIDTH) * 100}%`;
            pin.style.top = `${(y / MAP_HEIGHT) * 100}%`;
            return [territory.id, pin];
        }));
        stage.replaceChildren(createSpainMap(), ...pins.values());
    };

    const buildOptions = () => {
        const createOption = ({ id, nombre }) => {
            const option = el('option', { value: id, dataset: { name: nombre } });
            options.set(id, option);
            return option;
        };
        const byName = [...data.territorios].sort((left, right) => left.nombre.localeCompare(right.nombre, 'es'));
        const group = (label, list) => (
            list.length > 0 ? el('optgroup', { label }, ...list.map(createOption)) : null
        );

        options = new Map();
        select.replaceChildren(...[
            createOption({ id: '', nombre: 'Todas' }),
            group('España', byName.filter(({ extranjero }) => !extranjero)),
            group('Fuera de España', byName.filter(({ extranjero }) => extranjero)),
            data.sinUbicar > 0 ? createOption({ id: UNPLACED, nombre: 'Sin ubicar' }) : null
        ].filter(Boolean));
    };

    const createDecade = (decade, children, span) => {
        const button = el(
            'button',
            { type: 'button', className: 'timeline-decade', dataset: { decade } },
            children,
            el('span', { className: 'timeline-label', text: decade === WITHOUT_YEAR ? 'Sin fecha' : String(decade) })
        );
        button.style.setProperty('--years', String(span));
        decades.set(decade, button);
        return button;
    };

    // Cada década ocupa lo que duran sus años dentro del catálogo: la primera y la última pueden ser más cortas.
    const buildTimeline = () => {
        const { desde, hasta, sinFecha } = data.anios;
        decades = new Map();
        years = new Map();
        const buttons = [];

        for (let decade = decadeOf({ year: desde }); desde && decade <= hasta; decade += 10) {
            const bars = el('span', { className: 'timeline-bars', 'aria-hidden': 'true' });
            for (let year = Math.max(decade, desde); year <= Math.min(decade + 9, hasta); year += 1) {
                const bar = el('span', { className: 'timeline-year', dataset: { year } });
                years.set(year, bar);
                bars.append(bar);
            }
            buttons.push(createDecade(decade, bars, bars.childElementCount));
        }
        if (sinFecha > 0) {
            buttons.push(createDecade(WITHOUT_YEAR, null, 4));
        }
        timeline.replaceChildren(...buttons);
    };

    const setPressed = (button, { count, selected, label }) => {
        button.setAttribute('aria-pressed', String(selected));
        button.setAttribute('aria-label', `${label}: ${discsLabel(count)}`);
        // Lo que se queda a cero no se puede elegir, salvo para quitarlo si ya estaba puesto.
        button.disabled = count === 0 && !selected;
    };

    const renderDetail = (territory) => {
        if (territory === UNPLACED) {
            detail.replaceChildren(
                el('h4', { className: 'map-detail-title', text: 'Sin ubicar.' }),
                el('p', { text: 'De estos artistas no consta con claridad dónde nacieron o dónde se formó el grupo.' })
            );
        }
        const chosen = data.territorios.find(({ id }) => id === territory);
        if (chosen) {
            const { nombre, comunidad, total, desde, hasta, artistas } = chosen;
            const period = desde === hasta ? `de ${desde}` : `de ${desde} a ${hasta}`;
            detail.replaceChildren(
                el('h4', { className: 'map-detail-title', text: `${nombre}.` }),
                el('p', { text: `${comunidad && comunidad !== nombre ? `${comunidad}. ` : ''}En total, ${discsLabel(total)}${desde ? ` ${period}` : ''}.` }),
                el('details', {}, el('summary', {
                    text: `De dónde es ${artistas.length === 1 ? 'el artista' : `cada uno de los ${artistas.length} artistas`}`
                }), el('ul', { className: 'map-artists' }, ...artistas.map((artist) => el(
                    'li',
                    {},
                    el('strong', { text: artist.nombre }),
                    el('span', { text: describeOrigin(artist, chosen) }),
                    el('a', {
                        href: artist.fuente,
                        target: '_blank',
                        rel: 'noopener noreferrer',
                        text: 'Fuente',
                        'aria-label': `Fuente de la procedencia de ${artist.nombre} (se abre en otra pestaña)`
                    })
                ))))
            );
        }
        detail.hidden = !territory;
    };

    const update = ({ forTerritories, forDecades, territory, decade }) => {
        const byTerritory = countBy(forTerritories, territoriesOf);
        const byYear = countBy(forDecades, ({ year }) => [year]);
        const byDecade = countBy(forDecades, (disc) => [decadeOf(disc)]);
        const largest = Math.max(1, ...data.territorios.map(({ total }) => total));
        const tallest = Math.max(1, ...[...years.keys()].map((year) => byYear.get(year) || 0));

        pins.forEach((pin, id) => {
            const count = byTerritory.get(id) || 0;
            pin.querySelector('.map-pin-count').textContent = String(count);
            pin.style.setProperty('--weight', Math.sqrt(count / largest).toFixed(3));
            setPressed(pin, { count, selected: id === territory, label: pin.querySelector('.map-pin-name').textContent });
        });
        options.forEach((option, id) => {
            const count = id ? byTerritory.get(id) || 0 : forTerritories.length;
            option.textContent = `${option.dataset.name} (${count})`;
            option.disabled = count === 0 && Boolean(id) && id !== territory;
        });
        select.value = territory;

        years.forEach((bar, year) => {
            bar.style.setProperty('--height', ((byYear.get(year) || 0) / tallest).toFixed(3));
        });
        decades.forEach((button, value) => setPressed(button, {
            count: byDecade.get(value) || 0,
            selected: value === decade,
            label: describeDecade(value)
        }));
        renderDetail(territory);
    };

    const setData = (payload) => {
        data = payload;
        buildPins();
        buildOptions();
        buildTimeline();
        note.textContent = `${discsLabel(data.total)}: ${data.ubicados} con artistas de España, `
            + `${data.fueraDeEspana} de fuera y ${data.sinUbicar} sin ubicar.`;
    };

    // Volver a pulsar lo elegido lo quita.
    stage.addEventListener('click', (event) => {
        const pin = event.target.closest('.map-pin');
        if (pin) onTerritory(pin.getAttribute('aria-pressed') === 'true' ? '' : pin.dataset.territory);
    });
    select.addEventListener('change', () => onTerritory(select.value));
    timeline.addEventListener('click', (event) => {
        const button = event.target.closest('.timeline-decade');
        if (!button) return;
        const value = button.dataset.decade === WITHOUT_YEAR ? WITHOUT_YEAR : Number(button.dataset.decade);
        onDecade(button.getAttribute('aria-pressed') === 'true' ? null : value);
    });

    return { setData, update };
};
