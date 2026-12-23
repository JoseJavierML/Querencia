const { redactUrl } = require('./redactUrl');

test.each([
    ['/api/auth/verify/4f1c9a', '/api/auth/verify/[oculto]'],
    ['/api/auth/verify/4f1c9a?x=1', '/api/auth/verify/[oculto]?x=1'],
    ['/api/auth/google/callback?code=4%2F0A&scope=email&state=zz', '/api/auth/google/callback?code=[oculto]&scope=email&state=[oculto]'],
    ['/api/archivo/buscar?q=camaron', '/api/archivo/buscar?q=camaron'],
    [undefined, '']
])('%s se escribe en el registro como «%s»', (url, expected) => {
    expect(redactUrl(url)).toBe(expected);
});
