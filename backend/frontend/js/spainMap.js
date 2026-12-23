// Silueta propia de España para El Mapa: va dentro de la aplicación, sin teselas ni peticiones externas.
// Los contornos están simplificados a mano, en pares [longitud, latitud]: orientan, no miden.

const PENINSULA = [
    // Cantábrico y costa gallega.
    [-1.79, 43.37], [-1.99, 43.32], [-2.2, 43.31], [-2.42, 43.33], [-2.75, 43.45], [-3.02, 43.36], [-3.22, 43.39],
    [-3.44, 43.45], [-3.59, 43.51], [-3.78, 43.48], [-4.04, 43.44], [-4.4, 43.39], [-4.75, 43.43], [-5.07, 43.47],
    [-5.27, 43.53], [-5.66, 43.55], [-5.85, 43.65], [-5.96, 43.58], [-6.25, 43.59], [-6.54, 43.55], [-7.03, 43.56],
    [-7.35, 43.68], [-7.69, 43.79], [-7.87, 43.77], [-8.08, 43.66], [-8.31, 43.56], [-8.22, 43.43], [-8.4, 43.38],
    [-8.81, 43.33], [-9.21, 43.16], [-9.27, 42.89], [-9.08, 42.75], [-9.09, 42.57], [-8.84, 42.6], [-8.88, 42.43],
    [-8.68, 42.41], [-8.87, 42.25], [-8.66, 42.29], [-8.88, 42.11], [-8.87, 41.88],
    // Raya con Portugal.
    [-8.65, 42.05], [-8.25, 42.13], [-8.08, 42.02], [-8.2, 41.87], [-7.9, 41.87], [-7.42, 41.81], [-7.18, 41.89],
    [-6.98, 41.96], [-6.57, 41.94], [-6.54, 41.68], [-6.2, 41.58], [-6.45, 41.32], [-6.78, 41.03], [-6.93, 41.02],
    [-6.81, 40.85], [-6.8, 40.4], [-7.02, 40.19], [-6.88, 40.01], [-7.01, 39.67], [-7.54, 39.66], [-7.3, 39.45],
    [-7.13, 39.17], [-6.96, 39.03], [-7.03, 38.87], [-7.27, 38.7], [-7.32, 38.44], [-7.1, 38.18], [-6.94, 38.2],
    [-7, 38.02], [-7.26, 37.98], [-7.45, 37.7], [-7.51, 37.52], [-7.4, 37.18],
    // Atlántico, Estrecho y Mediterráneo.
    [-7.1, 37.21], [-6.94, 37.16], [-6.55, 36.98], [-6.37, 36.79], [-6.44, 36.73], [-6.29, 36.6], [-6.27, 36.48],
    [-6.09, 36.28], [-6.03, 36.18], [-5.8, 36.09], [-5.61, 36], [-5.44, 36.07], [-5.42, 36.17], [-5.34, 36.15],
    [-5.15, 36.42], [-4.88, 36.5], [-4.64, 36.5], [-4.42, 36.71], [-4.09, 36.74], [-3.76, 36.73], [-3.36, 36.72],
    [-3.02, 36.74], [-2.77, 36.68], [-2.56, 36.81], [-2.36, 36.83], [-2.19, 36.72], [-1.9, 36.96], [-1.82, 37.18],
    [-1.6, 37.38], [-1.32, 37.56], [-0.99, 37.58], [-0.69, 37.63], [-0.78, 37.83], [-0.68, 37.98], [-0.51, 38.2],
    [-0.42, 38.38], [-0.13, 38.53], [0.05, 38.63], [0.23, 38.74], [0.02, 38.88], [-0.2, 39.15], [-0.33, 39.45],
    [-0.21, 39.67], [0.02, 39.98], [0.2, 40.14], [0.42, 40.37], [0.6, 40.6], [0.87, 40.72], [0.72, 40.83],
    [1.06, 41.07], [1.26, 41.11], [1.73, 41.21], [2.1, 41.29], [2.45, 41.53], [2.8, 41.67], [3.13, 41.83],
    [3.22, 41.97], [3.12, 42.17], [3.31, 42.31], [3.17, 42.43],
    // Pirineos.
    [2.86, 42.46], [2.45, 42.39], [2.1, 42.42], [1.73, 42.5], [1.45, 42.43], [1.44, 42.6], [1.17, 42.71],
    [0.86, 42.82], [0.66, 42.84], [0.66, 42.69], [0.3, 42.68], [-0.04, 42.69], [-0.31, 42.84], [-0.53, 42.8],
    [-0.75, 42.95], [-1.15, 43.01], [-1.44, 43.05], [-1.38, 43.25], [-1.62, 43.25]
];

const ISLANDS = [
    // Mallorca, Menorca, Ibiza y Formentera.
    [[2.35, 39.58], [2.56, 39.77], [3.07, 39.95], [3.2, 39.86], [3.12, 39.79], [3.46, 39.7], [3.32, 39.45], [3.07, 39.27], [2.79, 39.36], [2.66, 39.55], [2.5, 39.47]],
    [[3.8, 40], [3.83, 40.06], [4.09, 40.07], [4.32, 39.88], [4.26, 39.81]],
    [[1.21, 38.88], [1.31, 39.04], [1.55, 39.12], [1.62, 39], [1.4, 38.83]],
    [[1.39, 38.7], [1.48, 38.73], [1.58, 38.67]],
    // Ceuta y Melilla.
    [[-5.37, 35.92], [-5.28, 35.92], [-5.29, 35.87], [-5.37, 35.87]],
    [[-2.98, 35.32], [-2.92, 35.33], [-2.92, 35.27], [-2.97, 35.27]]
];

const CANARY_ISLANDS = [
    [[-18, 28.78], [-17.85, 28.85], [-17.73, 28.74], [-17.84, 28.46]],
    [[-18.16, 27.75], [-17.96, 27.84], [-17.89, 27.8], [-17.98, 27.64]],
    [[-17.34, 28.13], [-17.25, 28.21], [-17.11, 28.11], [-17.23, 28.02]],
    [[-16.92, 28.35], [-16.33, 28.57], [-16.12, 28.55], [-16.42, 28.15], [-16.69, 28]],
    [[-15.83, 27.97], [-15.7, 28.16], [-15.42, 28.17], [-15.38, 27.86], [-15.58, 27.73]],
    [[-14.5, 28.06], [-14.22, 28.17], [-14, 28.7], [-13.87, 28.75], [-13.86, 28.32], [-14.15, 28.18]],
    [[-13.88, 28.86], [-13.86, 29.01], [-13.48, 29.24], [-13.42, 29.18], [-13.6, 28.92]]
];

// Un grado de longitud mide menos que uno de latitud: a 40° norte, un 77 %.
const LONGITUDE_RATIO = Math.cos((40 * Math.PI) / 180);
const SCALE = 100;
const WEST = -9.6;
const NORTH = 44.05;

export const MAP_WIDTH = 1090;
export const MAP_HEIGHT = 900;

export const toMapPoint = (lon, lat) => ({
    x: (lon - WEST) * LONGITUDE_RATIO * SCALE,
    y: (NORTH - lat) * SCALE
});

// Canarias va en un recuadro, más pequeña y fuera de su sitio, como en cualquier mapa de España.
const CANARY_BOX = { x: 4, y: 766, width: 218, height: 126 };
const toCanaryPoint = (lon, lat) => ({
    x: CANARY_BOX.x + 14 + (lon + 18.2) * 0.88 * 45,
    y: CANARY_BOX.y + 22 + (29.35 - lat) * 45
});

const toPath = (outline, project) => `${outline
    .map(([lon, lat], index) => {
        const { x, y } = project(lon, lat);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('')}Z`;

const LAND = [PENINSULA, ...ISLANDS].map((outline) => toPath(outline, toMapPoint)).join('');
const CANARY_LAND = CANARY_ISLANDS.map((outline) => toPath(outline, toCanaryPoint)).join('');
const GROOVES = 17;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const svg = (tag, attributes = {}, ...children) => {
    const node = document.createElementNS(SVG_NAMESPACE, tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    node.append(...children);
    return node;
};

/** Dibujo decorativo: los puntos con información son botones que se colocan encima. */
export const createSpainMap = () => {
    // Los surcos de un vinilo con el centro en la península, recortados con la costa.
    const center = toMapPoint(-3.7, 40.4);
    const grooves = Array.from({ length: GROOVES }, (_, index) => svg('circle', {
        cx: center.x.toFixed(1),
        cy: center.y.toFixed(1),
        r: 36 * (index + 1)
    }));

    return svg(
        'svg',
        { class: 'map-land', viewBox: `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`, 'aria-hidden': 'true', focusable: 'false' },
        svg('defs', {}, svg('clipPath', { id: 'mapLandClip' }, svg('path', { d: LAND }))),
        svg('path', { class: 'map-shape', d: LAND }),
        svg('g', { class: 'map-grooves', 'clip-path': 'url(#mapLandClip)' }, ...grooves),
        svg('path', { class: 'map-coast', d: LAND }),
        svg('rect', { class: 'map-inset', ...CANARY_BOX, rx: 10 }),
        svg('path', { class: 'map-shape map-coast', d: CANARY_LAND })
    );
};
