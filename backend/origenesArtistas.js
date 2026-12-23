const { slugify } = require('./archivoUtils');

/**
 * Procedencia de los artistas de El Archivo, para situar sus discos en El Mapa.
 *
 * La ficha de un disco no dice de dónde es: ni iTunes ni el esquema tienen ese dato. Lo único que se
 * puede confirmar es dónde nació el artista o dónde se formó el grupo, y eso es lo que hay aquí. No es
 * el lugar de grabación ni la escena en la que hizo carrera.
 *
 * Cada línea lleva su fuente. Se revisaron el 23/12/2026 comparando Wikipedia con Wikidata (P19 y P740):
 * - Si no coincidían en el municipio pero sí en la provincia, `municipio` queda en `null`.
 * - Si no había un lugar claro, el artista va a `SIN_CONFIRMAR` y sus discos salen como «Sin ubicar».
 */

// Las coordenadas son las del centro aproximado de la provincia, según Wikidata (P625).
const TERRITORIOS = Object.freeze({
    alicante: { nombre: 'Alicante', comunidad: 'Comunitat Valenciana', lat: 38.5, lon: -0.5 },
    almeria: { nombre: 'Almería', comunidad: 'Andalucía', lat: 37.02, lon: -2.44 },
    badajoz: { nombre: 'Badajoz', comunidad: 'Extremadura', lat: 38.67, lon: -6.17 },
    baleares: { nombre: 'Islas Baleares', comunidad: 'Islas Baleares', lat: 39.61, lon: 3.03 },
    barcelona: { nombre: 'Barcelona', comunidad: 'Cataluña', lat: 41.45, lon: 2.08 },
    cadiz: { nombre: 'Cádiz', comunidad: 'Andalucía', lat: 36.5, lon: -5.75 },
    castellon: { nombre: 'Castellón', comunidad: 'Comunitat Valenciana', lat: 40.17, lon: -0.17 },
    ceuta: { nombre: 'Ceuta', comunidad: 'Ceuta', lat: 35.89, lon: -5.3 },
    cordoba: { nombre: 'Córdoba', comunidad: 'Andalucía', lat: 38, lon: -4.83 },
    girona: { nombre: 'Girona', comunidad: 'Cataluña', lat: 42.17, lon: 2.67 },
    granada: { nombre: 'Granada', comunidad: 'Andalucía', lat: 37.25, lon: -3.25 },
    huelva: { nombre: 'Huelva', comunidad: 'Andalucía', lat: 37.67, lon: -7 },
    jaen: { nombre: 'Jaén', comunidad: 'Andalucía', lat: 38, lon: -3.5 },
    madrid: { nombre: 'Madrid', comunidad: 'Comunidad de Madrid', lat: 40.4, lon: -3.72 },
    malaga: { nombre: 'Málaga', comunidad: 'Andalucía', lat: 36.72, lon: -4.42 },
    sevilla: { nombre: 'Sevilla', comunidad: 'Andalucía', lat: 37.5, lon: -5.5 },
    toledo: { nombre: 'Toledo', comunidad: 'Castilla-La Mancha', lat: 39.8, lon: -4.15 },
    // Fuera de España: no llevan punto en el mapa.
    argentina: { nombre: 'Argentina', extranjero: true },
    cuba: { nombre: 'Cuba', extranjero: true },
    francia: { nombre: 'Francia', extranjero: true },
    'republica-dominicana': { nombre: 'República Dominicana', extranjero: true }
});

const ORIGENES = Object.freeze([
    { artista: 'Camarón de la Isla', territorio: 'cadiz', municipio: 'San Fernando', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Camar%C3%B3n_de_la_Isla' },
    { artista: 'Paco de Lucía', territorio: 'cadiz', municipio: 'Algeciras', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Paco_de_Luc%C3%ADa' },
    { artista: 'Enrique Morente', territorio: 'granada', municipio: 'Granada', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Enrique_Morente' },
    { artista: 'Manolo Sanlúcar', territorio: 'cadiz', municipio: 'Sanlúcar de Barrameda', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Manolo_Sanl%C3%BAcar' },
    { artista: 'El Lebrijano', territorio: 'sevilla', municipio: 'Lebrija', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Juan_Pe%C3%B1a_%22El_Lebrijano%22' },
    { artista: 'Carmen Linares', territorio: 'jaen', municipio: 'Linares', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Carmen_Linares' },
    { artista: 'José Mercé', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Jos%C3%A9_Merc%C3%A9' },
    { artista: 'Miguel Poveda', territorio: 'barcelona', municipio: null, vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Miguel_Poveda' },
    { artista: 'Mayte Martín', territorio: 'barcelona', municipio: 'Barcelona', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Mayte_Mart%C3%ADn' },
    { artista: 'Estrella Morente', territorio: 'granada', municipio: 'Granada', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Estrella_Morente' },
    { artista: 'Diego Carrasco', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Diego_Carrasco' },
    { artista: 'Moraíto', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Mora%C3%ADto_Chico' },
    { artista: 'Tomatito', territorio: 'almeria', municipio: 'Almería', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Tomatito' },
    { artista: 'Vicente Amigo', territorio: 'sevilla', municipio: 'Guadalcanal', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Vicente_Amigo' },
    { artista: 'El Cabrero', territorio: 'sevilla', municipio: 'Aznalcóllar', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/El_Cabrero' },
    { artista: 'Remedios Amaya', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Remedios_Amaya' },
    { artista: 'Rancapino Chico', territorio: 'cadiz', municipio: 'Chiclana de la Frontera', vinculo: 'nacimiento', fuente: 'https://conciertos.club/artistas/rancapino-chico' },
    { artista: 'María Terremoto', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'nacimiento', fuente: 'https://www.wikidata.org/wiki/Q65209111' },
    { artista: 'Kiki Morente', territorio: 'granada', municipio: 'Granada', vinculo: 'nacimiento', fuente: 'https://www.wikidata.org/wiki/Q48119788' },
    { artista: 'Rosario La Tremendita', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'nacimiento', fuente: 'https://conciertos.club/artistas/rosario-la-tremendita' },
    { artista: 'La Tania', territorio: 'alicante', municipio: 'El Campello', vinculo: 'nacimiento', fuente: 'https://www.wikidata.org/wiki/Q132177484' },
    { artista: 'Yerai Cortés', territorio: 'alicante', municipio: 'Alicante', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Yerai_Cort%C3%A9s' },
    { artista: 'Lole y Manuel', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Lole_y_Manuel' },
    { artista: 'Triana', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Triana_(banda)' },
    { artista: 'Alameda', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Alameda_(banda)' },
    { artista: 'Medina Azahara', territorio: 'cordoba', municipio: 'Córdoba', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Medina_Azahara_(banda)' },
    { artista: 'Smash', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Smash_(banda)' },
    { artista: 'Pata Negra', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://www.wikidata.org/wiki/Q2240661' },
    { artista: 'Raimundo Amador', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Raimundo_Amador' },
    { artista: 'Kiko Veneno', territorio: 'girona', municipio: 'Figueras', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Kiko_Veneno' },
    { artista: 'Ketama', territorio: 'madrid', municipio: 'Madrid', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Ketama_(grupo_musical)' },
    { artista: 'Ray Heredia', territorio: 'madrid', municipio: 'Madrid', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Ray_Heredia' },
    { artista: 'José El Francés', territorio: 'francia', municipio: 'Montpellier', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Jos%C3%A9_el_Franc%C3%A9s' },
    { artista: 'Martirio', territorio: 'huelva', municipio: 'Huelva', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Martirio_(cantante)' },
    { artista: 'Pepe Habichuela', territorio: 'granada', municipio: 'Granada', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Pepe_Habichuela' },
    { artista: 'Niña Pastori', territorio: 'cadiz', municipio: 'San Fernando', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Ni%C3%B1a_Pastori' },
    { artista: 'Navajita Plateá', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Navajita_Plate%C3%A1' },
    { artista: 'Peret', territorio: 'barcelona', municipio: 'Mataró', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Peret' },
    { artista: 'Gato Pérez', territorio: 'argentina', municipio: 'Buenos Aires', vinculo: 'nacimiento', fuente: 'https://www.wikidata.org/wiki/Q3753186' },
    { artista: 'Los Amaya', territorio: 'barcelona', municipio: 'Barcelona', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Los_Amaya' },
    { artista: 'Bambino', territorio: 'sevilla', municipio: 'Utrera', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Bambino_(cantante)' },
    { artista: 'Las Grecas', territorio: 'madrid', municipio: 'Madrid', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Las_Grecas' },
    { artista: 'Los Chichos', territorio: 'madrid', municipio: 'Madrid', vinculo: 'formacion', fuente: 'https://en.wikipedia.org/wiki/Los_Chichos' },
    { artista: 'Los Chunguitos', territorio: 'madrid', municipio: 'Madrid', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Los_Chunguitos' },
    { artista: 'Manzanita', territorio: 'madrid', municipio: 'Madrid', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Manzanita' },
    { artista: 'Gipsy Kings', territorio: 'francia', municipio: null, vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Gipsy_Kings' },
    { artista: 'Bebo Valdés', territorio: 'cuba', municipio: 'Quivicán', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Bebo_Vald%C3%A9s' },
    { artista: 'Diego El Cigala', territorio: 'madrid', municipio: 'Madrid', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Diego_el_Cigala' },
    { artista: 'Michel Camilo', territorio: 'republica-dominicana', municipio: 'Santo Domingo', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Michel_Camilo' },
    { artista: 'Chano Domínguez', territorio: 'cadiz', municipio: 'Cádiz', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Chano_Dom%C3%ADnguez' },
    { artista: 'Buika', territorio: 'baleares', municipio: 'Palma de Mallorca', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Concha_Buika' },
    { artista: 'Radio Tarifa', territorio: 'madrid', municipio: 'Madrid', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Radio_Tarifa' },
    { artista: 'Chambao', territorio: 'malaga', municipio: 'Málaga', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Chambao' },
    { artista: 'Ojos de Brujo', territorio: 'barcelona', municipio: 'Barcelona', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Ojos_de_Brujo' },
    { artista: 'La Shica', territorio: 'ceuta', municipio: 'Ceuta', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/La_Shica' },
    { artista: 'Los Delinqüentes', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Los_Delinq%C3%BCentes' },
    { artista: 'Tomasito', territorio: 'cadiz', municipio: 'Jerez de la Frontera', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Tomasito' },
    { artista: 'Muchachito Bombo Infierno', territorio: 'barcelona', municipio: 'Santa Coloma de Gramanet', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Muchachito_Bombo_Infierno' },
    { artista: 'Juanito Makandé', territorio: 'cadiz', municipio: 'La Línea de la Concepción', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Juanito_Makand%C3%A9' },
    { artista: 'Las Migas', territorio: 'barcelona', municipio: 'Barcelona', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Las_Migas' },
    { artista: 'Maruja Limón', territorio: 'barcelona', municipio: 'Barcelona', vinculo: 'formacion', fuente: 'https://beteve.cat/artic/maruja-limon-ante-mi/' },
    { artista: 'Silvia Pérez Cruz', territorio: 'girona', municipio: 'Palafrugell', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/S%C3%ADlvia_P%C3%A9rez_Cruz' },
    { artista: 'Los Planetas', territorio: 'granada', municipio: 'Granada', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Los_Planetas_(banda)' },
    { artista: 'Pony Bravo', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://www.wikidata.org/wiki/Q89409343' },
    { artista: 'Niño de Elche', territorio: 'alicante', municipio: 'Elche', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Ni%C3%B1o_de_Elche' },
    { artista: 'Rocío Márquez', territorio: 'huelva', municipio: 'Huelva', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Roc%C3%ADo_M%C3%A1rquez' },
    { artista: 'Rosalía', territorio: 'barcelona', municipio: 'San Esteban Sasroviras', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Rosal%C3%ADa_(cantante)' },
    { artista: 'María José Llergo', territorio: 'cordoba', municipio: 'Pozoblanco', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Mar%C3%ADa_Jos%C3%A9_Llergo' },
    { artista: 'Soleá Morente', territorio: 'madrid', municipio: 'Madrid', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Sole%C3%A1_Morente' },
    { artista: 'Queralt Lahoz', territorio: 'barcelona', municipio: 'Santa Coloma de Gramanet', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Queralt_Lahoz' },
    { artista: 'Ángeles Toledano', territorio: 'jaen', municipio: 'Villanueva de la Reina', vinculo: 'nacimiento', fuente: 'https://es.ara.cat/cultura/musica/no-puedes-quedarte-medias-quieres-transmitir-emocion-tienes_128_5555804.html' },
    { artista: 'Califato ¾', territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Califato_%C2%BE' },
    { artista: "Derby Motoreta's Burrito Kachimba", territorio: 'sevilla', municipio: 'Sevilla', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/Derby_Motoreta%E2%80%99s_Burrito_Kachimba' },
    { artista: 'C. Tangana', territorio: 'madrid', municipio: null, vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/C._Tangana' },
    { artista: 'Guitarricadelafuente', territorio: 'castellon', municipio: 'Benicasim', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Guitarricadelafuente' },
    { artista: 'Judeline', territorio: 'cadiz', municipio: null, vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Judeline' },
    { artista: 'La Plazuela', territorio: 'granada', municipio: 'Granada', vinculo: 'formacion', fuente: 'https://es.wikipedia.org/wiki/La_Plazuela' },
    { artista: 'Sanguijuelas del Guadiana', territorio: 'badajoz', municipio: 'Casas de Don Pedro', vinculo: 'formacion', fuente: 'https://www.wikidata.org/wiki/Q136149166' },
    { artista: 'Israel Fernández', territorio: 'toledo', municipio: 'Corral de Almaguer', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Israel_Fern%C3%A1ndez' }
]);

// Artistas del catálogo que se buscaron y no tienen un lugar que se pueda dar por bueno.
const SIN_CONFIRMAR = Object.freeze({
    Elbicho: 'Wikipedia lo describe como mitad madrileño y mitad ilicitano.',
    'La Barbería del Sur': 'Wikipedia, Wikidata y MusicBrainz solo dicen «España».',
    'Los Evangelistas': 'Sin ficha en Wikipedia ni en Wikidata. Sus miembros son de grupos de Granada, pero no consta dónde se formó.'
});

const originsByArtist = new Map(ORIGENES.map((origin) => [slugify(origin.artista), origin]));
const COLLABORATION_SEPARATOR = /\s+&\s+|\s*,\s+|\s+(?:feat|ft)\.?\s+/i;

/** Nombres de quienes firman un disco. */
const splitArtists = (artist) => {
    if (typeof artist !== 'string' || !artist.trim()) return [];
    // Primero el nombre completo: así «Lole y Manuel» o un grupo con «&» no se parten.
    if (originsByArtist.has(slugify(artist))) return [artist.trim()];
    return artist.split(COLLABORATION_SEPARATOR).map((name) => name.trim()).filter(Boolean);
};

/** Orígenes confirmados de quien firma un disco. Una colaboración puede tener varios. */
const findOrigins = (artist) => [
    ...new Set(splitArtists(artist).map((name) => originsByArtist.get(slugify(name))).filter(Boolean))
];

module.exports = { TERRITORIOS, ORIGENES, SIN_CONFIRMAR, splitArtists, findOrigins };
