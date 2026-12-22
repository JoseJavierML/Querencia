export class ApiError extends Error {
    constructor(status, message, code = 'API_ERROR', details = {}) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        // Cuerpo de la respuesta: algunos 409 dicen con qué disco o pista chocan.
        this.details = details;
    }
}
