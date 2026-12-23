const os = require('os');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
require('dotenv').config();
const UserModel = require('./userModel');

beforeAll(async () => {
    const testUri = process.env.MONGO_URI 
        ? process.env.MONGO_URI.replace('/querencia?', '/querencia_test?') 
        : 'mongodb://127.0.0.1:27017/querencia_test';
        
    // El driver carga `os` con import(), que Jest no admite: sin esto se identifica con los
    // datos vacíos y un servidor MongoDB estándar rechaza la conexión.
    await mongoose.connect(testUri, { runtimeAdapters: { os } });
});

beforeEach(async () => {
    await UserModel.reset();
});

afterAll(async () => {
    await mongoose.connection.close();
});

describe('Gestión de Usuarios (Persistencia en MongoDB con Bcrypt)', () => {
    
    test('1. Permite registrar un usuario nuevo', async () => {
        const user = await UserModel.create('test@correo.com', 'clave123', 'tokenFalso123');
        
        expect(user.email).toBe('test@correo.com');
        expect(user.role).toBe('usuario'); 
        expect(user.status).toBe('pendiente'); 
        expect(user.password).not.toBe('clave123'); 
    });

    test('2. Comprueba caso de error: falla al registrar un email ya existente', async () => {
        await UserModel.create('test@correo.com', 'clave123', 'tokenFalso123');
        
        await expect(
            UserModel.create('test@correo.com', 'otraClave', 'tokenFalso456')
        ).rejects.toThrow('El email ya está registrado');
    });

    test('3. Permite listar a los usuarios registrados', async () => {
        await UserModel.create('lista@correo.com', 'clave123', 'tokenFalso123');
        
        const users = await UserModel.getAll();
        expect(users.length).toBeGreaterThan(0);
    });

    test('3b. getAll no expone el hash de contraseña ni el token de verificación', async () => {
        await UserModel.create('seguro@correo.com', 'clave123', 'tokenSecreto');

        const users = await UserModel.getAll();
        const user = users.find((item) => item.email === 'seguro@correo.com');

        expect(user).toBeDefined();
        expect(user.password).toBeUndefined();
        expect(user.verificationToken).toBeUndefined();
        expect(user.role).toBe('usuario');
        expect(user.status).toBe('pendiente');
    });

    test('4. Comprueba correctamente si un usuario está activo', async () => {
        await UserModel.create('activo@correo.com', 'clave123', 'tokenActivo');
        await UserModel.verifyUser('tokenActivo'); 

        await UserModel.create('pendiente@correo.com', 'clave123', 'tokenPendiente');
        
        const esActivo = await UserModel.isActive('activo@correo.com'); 
        const esPendiente = await UserModel.isActive('pendiente@correo.com'); 
        
        expect(esActivo).toBe(true);
        expect(esPendiente).toBe(false);
    });

    test('5. Permite eliminar un usuario y lanza error si no existe', async () => {
        await UserModel.create('borrar@correo.com', 'clave123', 'tokenFalso');
        
        const resultado = await UserModel.delete('borrar@correo.com'); 
        expect(resultado).toBe(true);
        
        await expect(
            UserModel.delete('borrar@correo.com')
        ).rejects.toThrow('Usuario no encontrado'); 
    });

    test('6. Verifica el login comprobando el hash y estado activo', async () => {
        await UserModel.create('login@correo.com', 'secreto123', 'tokenLogin');

        await expect(
            UserModel.login('login@correo.com', 'secreto123')
        ).rejects.toThrow('Debes verificar tu correo antes de entrar');

        await UserModel.verifyUser('tokenLogin');
        
        const validUser = await UserModel.login('login@correo.com', 'secreto123');
        expect(validUser.email).toBe('login@correo.com');

        await expect(
            UserModel.login('login@correo.com', 'claveFalsa')
        ).rejects.toThrow('Credenciales incorrectas');
    });

    test('6b. Sin la contraseña correcta no se sabe si la cuenta existe ni si está pendiente', async () => {
        await UserModel.create('pendiente@correo.com', 'secreto123', 'tokenPendiente');
        const compare = jest.spyOn(bcrypt, 'compare');

        await expect(UserModel.login('pendiente@correo.com', 'claveFalsa')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
        await expect(UserModel.login('nadie@correo.com', 'claveFalsa')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

        // También se compara una contraseña si la cuenta no existe, para tardar lo mismo.
        expect(compare).toHaveBeenCalledTimes(2);
        compare.mockRestore();
    });

    test('7. Una cuenta creada con Google recibe una contraseña aleatoria de 32 bytes', async () => {
        const hash = jest.spyOn(bcrypt, 'hash');

        const user = await UserModel.loginConGoogle('google@correo.com');
        await UserModel.loginConGoogle('otra@correo.com');
        const passwords = hash.mock.calls.map(([password]) => password);
        hash.mockRestore();

        expect(user).toMatchObject({ role: 'usuario', status: 'activo' });
        passwords.forEach((password) => expect(password).toMatch(/^[0-9a-f]{64}$/));
        expect(new Set(passwords).size).toBe(2);
        await expect(bcrypt.compare(passwords[0], user.password)).resolves.toBe(true);
    });

    test('8. Entrar otra vez con Google no cambia la cuenta existente', async () => {
        const first = await UserModel.loginConGoogle('google@correo.com');
        const second = await UserModel.loginConGoogle('google@correo.com');

        expect(String(second._id)).toBe(String(first._id));
        expect(second.password).toBe(first.password);
    });

    test('9. Entrar con Google en una cuenta pendiente la activa y anula la contraseña del registro', async () => {
        await UserModel.create('ajena@correo.com', 'puesta-por-otro', 'tokenAjeno');

        const user = await UserModel.loginConGoogle('ajena@correo.com');

        expect(user.status).toBe('activo');
        await expect(UserModel.login('ajena@correo.com', 'puesta-por-otro')).rejects.toThrow('Credenciales incorrectas');
        await expect(UserModel.verifyUser('tokenAjeno')).rejects.toThrow('Token inválido');
    });
});