// Color dominante de la portada para teñir la luz ambiental del plato.
// ColorThief se descarga solo cuando hace falta; si el CDN o la imagen fallan
// (por ejemplo, una portada sin cabeceras CORS) se usa el latón de Querencia.

const COLOR_THIEF_URL = 'https://cdn.jsdelivr.net/npm/colorthief@2.6.0/dist/color-thief.mjs';

export const FALLBACK_AMBIENT = Object.freeze([184, 147, 69]);

let colorThiefPromise = null;

const loadColorThief = () => {
    if (!colorThiefPromise) {
        colorThiefPromise = import(COLOR_THIEF_URL)
            .then((module) => new module.default())
            .catch((error) => {
                colorThiefPromise = null;
                throw error;
            });
    }
    return colorThiefPromise;
};

const loadCorsImage = (url, timeoutMs) => new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error('La portada tardó demasiado')), timeoutMs);

    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => {
        clearTimeout(timer);
        resolve(image);
    };
    image.onerror = () => {
        clearTimeout(timer);
        reject(new Error('La portada no admite lectura de color'));
    };
    image.src = url;
});

const rgbToHsl = ([r, g, b]) => {
    const red = r / 255;
    const green = g / 255;
    const blue = b / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const lightness = (max + min) / 2;

    if (max === min) return [0, 0, lightness];

    const delta = max - min;
    const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    let hue;
    if (max === red) hue = (green - blue) / delta + (green < blue ? 6 : 0);
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;

    return [hue / 6, saturation, lightness];
};

const hslToRgb = ([hue, saturation, lightness]) => {
    if (saturation === 0) {
        const value = Math.round(lightness * 255);
        return [value, value, value];
    }

    const toChannel = (p, q, t) => {
        let shifted = t;
        if (shifted < 0) shifted += 1;
        if (shifted > 1) shifted -= 1;
        if (shifted < 1 / 6) return p + (q - p) * 6 * shifted;
        if (shifted < 1 / 2) return q;
        if (shifted < 2 / 3) return p + (q - p) * (2 / 3 - shifted) * 6;
        return p;
    };

    const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
    const p = 2 * lightness - q;
    return [
        Math.round(toChannel(p, q, hue + 1 / 3) * 255),
        Math.round(toChannel(p, q, hue) * 255),
        Math.round(toChannel(p, q, hue - 1 / 3) * 255)
    ];
};

// Una portada casi negra no daría luz y una saturada deslumbraría:
// se acota la luminosidad y la saturación para que el halo sea siempre suave.
export const softenColor = (rgb) => {
    if (!Array.isArray(rgb) || rgb.length < 3 || rgb.some((channel) => !Number.isFinite(channel))) {
        return FALLBACK_AMBIENT.slice();
    }

    const [hue, saturation, lightness] = rgbToHsl(rgb.slice(0, 3).map((channel) => Math.min(Math.max(channel, 0), 255)));
    return hslToRgb([
        hue,
        Math.min(saturation, 0.62),
        Math.min(Math.max(lightness, 0.42), 0.62)
    ]);
};

export const toCssColor = ([r, g, b]) => `rgb(${r} ${g} ${b})`;

export const extractAmbientColor = async (url, {
    loader = loadColorThief,
    imageLoader = loadCorsImage,
    timeoutMs = 4000
} = {}) => {
    if (typeof url !== 'string' || !url) {
        return FALLBACK_AMBIENT.slice();
    }

    try {
        const [thief, image] = await Promise.all([loader(), imageLoader(url, timeoutMs)]);
        // Calidad 20: muestrea uno de cada veinte píxeles; sobra para un halo difuso.
        return softenColor(thief.getColor(image, 20));
    } catch (error) {
        return FALLBACK_AMBIENT.slice();
    }
};
