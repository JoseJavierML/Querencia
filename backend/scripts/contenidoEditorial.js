/**
 * Contenido editorial de El Muro y programación de El Velo (D-54).
 *
 * Los discos se citan por artista y título y tienen que estar en El Archivo: de su
 * ficha salen la portada y el vídeo, que ya se comprobaron al cargar el catálogo.
 * Lo guarda cargarContenido.js, que nunca modifica lo que ya existe.
 */

// Se publican en este orden, así que el último queda el primero en El Muro.
const DEBATES = Object.freeze([
    {
        title: 'La leyenda del tiempo: ¿cuántas veces hay que oír un disco antes de descartarlo?',
        vinyl: { artist: 'Camarón de la Isla', title: 'La Leyenda del Tiempo' },
        content: [
            'En 1979 Camarón de la Isla publicó La leyenda del tiempo, con producción de Ricardo Pachón. Había versos de Lorca, batería, bajo eléctrico y las guitarras de Tomatito y Raimundo Amador. Vendió muy poco. A una parte de la afición le pareció una traición, y hubo quien devolvió el disco porque aquel no era su Camarón.',
            'Hoy es una referencia casi obligada del flamenco moderno. El disco es el mismo; lo que ha cambiado es el oído de quien lo pone.',
            'Eso invita a desconfiar un poco del primer juicio. A veces un disco no es malo ni raro: simplemente ha llegado antes que nosotros, y hay que darle la oportunidad de esperarnos.',
            '¿Qué disco rechazasteis de entrada y hoy defenderíais? ¿Qué cambió, el disco o vosotros?'
        ].join('\n\n')
    },
    {
        title: 'Me quedo contigo: la canción que cambió de escenario',
        vinyl: { artist: 'Los Chunguitos', title: 'Me quedo contigo' },
        content: [
            'A principios de los ochenta, «Me quedo contigo», de Los Chunguitos, sonaba en Deprisa, deprisa, la película de Carlos Saura. Durante mucho tiempo fue para muchos música de casete y de barrio: se cantaba en las fiestas y se callaba al hablar de buena música.',
            'En la gala de los Goya de 2019 la cantó Rosalía con el Cor Jove del Orfeó Català, y de pronto a todo el mundo le pareció una gran canción. El arreglo era otro, más solemne. La melodía y la letra llevaban ahí casi cuarenta años.',
            'No es un reproche a esa versión, que es preciosa. Es una pregunta sobre nosotros: cuánto pesan el escenario, la ropa y el nombre en eso que llamamos calidad.',
            '¿Qué canción os daba apuro reconocer que os gustaba? ¿Os lo sigue dando?'
        ].join('\n\n')
    },
    {
        title: 'Andaluces de Jaén: ¿qué le hace una canción a un poema?',
        vinyl: { artist: 'Carmen Linares', title: 'Andaluces de Jaén' },
        content: [
            'Miguel Hernández tituló su poema «Aceituneros», pero casi todos lo conocemos por cómo empieza: «Andaluces de Jaén». La culpa es de la música. Paco Ibáñez lo cantó a finales de los sesenta, después vinieron muchos más y hoy es el himno de la provincia.',
            'Carmen Linares lo lleva a su terreno en Verso a verso, el disco que dedicó al poeta en 2017. El poema está hecho de preguntas y el cante sabe preguntar: deja el verso en el aire, lo repite, lo aprieta. Donde el papel permite pasar de largo, la voz obliga a quedarse.',
            'También se pierde algo. Quien ha oído mucho una canción ya no puede leer el poema en silencio, porque la melodía llega antes que las palabras.',
            '¿Qué poema conocisteis primero por una canción? Cuando volvéis a él, ¿lo leéis o lo tarareáis?'
        ].join('\n\n')
    },
    {
        title: 'Maestranza: cuando la guitarra no acompaña a nadie',
        vinyl: { artist: 'Manolo Sanlúcar', title: 'Maestranza' },
        content: [
            'Estamos acostumbrados a que la letra nos diga qué sentir. Sin ella, muchos ponemos la música de fondo y seguimos con lo nuestro, como si una guitarra sola fuera la espera hasta que alguien empiece a cantar.',
            'Tauromagia, el disco que Manolo Sanlúcar publicó en 1988, pide justo lo contrario. Sigue una corrida desde el nacimiento del toro hasta la Puerta del Príncipe y deja casi todo el relato en manos de la guitarra. No hace falta que a uno le gusten los toros para entrar en él: en «Maestranza» se oye una plaza llenándose aunque nadie la nombre.',
            'Lo difícil es que no hay a qué agarrarse. Cada cual ve una cosa distinta y nadie puede decirle que se equivoca.',
            '¿Os cuesta escuchar música sin letra? ¿Qué hacéis mientras suena: imagináis algo, seguís el compás u os vais a otra parte?'
        ].join('\n\n')
    },
    {
        title: '¿Dónde escucháis mejor: a solas o con gente?',
        vinyl: { artist: 'Raimundo Amador', title: "Ay, qué gustito pa' mis orejas" },
        content: [
            "Raimundo Amador tiene una canción que se llama «Ay, qué gustito pa' mis orejas», y cuesta explicar mejor lo que buscamos al poner un disco. Gusto, sin más justificación.",
            'Pero ese gusto cambia con el sitio. Con auriculares, una canción es casi un secreto: se oyen los dedos sobre las cuerdas y el aire que toma quien canta. En una cocina llena de gente, la misma canción es de todos y nadie la escucha entera. Y en una peña o en un concierto pasa otra cosa: alguien dice «ole» en el momento justo, y ese ole ya forma parte de la música.',
            'Hemos ganado mucha comodidad escuchando a solas. Está menos claro que hayamos ganado música.',
            '¿Qué disco ponéis solo cuando no hay nadie en casa? ¿Y cuál os pide compañía?'
        ].join('\n\n')
    },
    {
        title: 'Revolá: cantar como se habla en tu pueblo',
        vinyl: { artist: 'Sanguijuelas del Guadiana', title: 'Revolá' },
        content: [
            'Sanguijuelas del Guadiana son de Casas de Don Pedro, un pueblo de La Siberia, en Badajoz. A su primer disco, de 2025, lo llamaron Revolá, escrito tal como se dice. El título ya avisa de lo que hay dentro: canciones de pueblo hechas por gente que no quiere sonar a otro sitio.',
            'El flamenco lo ha sabido siempre. Si a un cante se le corrige la pronunciación, se le rompe el compás, porque las sílabas que se pierden al hablar también son ritmo. En el pop y en el rock ha costado más: muchas veces se ha cantado con un acento prestado, más neutro, como si el propio restara seriedad.',
            'Tiene su riesgo, claro. Un acento también puede acabar siendo un adorno, algo que se pone porque queda bien.',
            '¿En qué notáis que un acento es de verdad? ¿Escucháis música en vuestra propia forma de hablar?'
        ].join('\n\n')
    },
    {
        title: 'Dos gardenias: ¿de dónde es una canción que ha cruzado el mar?',
        vinyl: { artist: 'Diego El Cigala', title: 'Dos gardenias' },
        content: [
            '«Dos gardenias» es un bolero de la pianista y compositora cubana Isolina Carrillo. Daniel Santos lo hizo popular en los años cuarenta y desde entonces lo ha cantado medio mundo. Diego El Cigala lo grabó en Dos lágrimas, en 2008, con una voz que viene del cante y sin quitarle al bolero su paso lento.',
            'El flamenco tiene nombre para estos viajes: cantes de ida y vuelta. Guajiras, milongas o colombianas que no se entienden sin América, aunque cueste decir qué puso cada orilla.',
            'El Cigala ya venía de ahí. En Lágrimas negras, con Bebo Valdés, ninguno de los dos necesitó disfrazarse del otro: cada uno siguió hablando en su idioma y la canción hizo de traductora.',
            'Cuando una canción cambia de país y de voz, ¿qué tiene que conservar para seguir siendo la misma?'
        ].join('\n\n')
    },
    {
        title: 'Los almendros: cuando una canción cuenta algo de casa',
        vinyl: { artist: 'La Tania & Yerai Cortés', title: 'Los almendros' },
        content: [
            '«Los almendros», de La Tania y Yerai Cortés, cierra La guitarra flamenca de Yerai Cortés, el documental de Antón Álvarez sobre el guitarrista y su familia. En 2025 ganó el Goya a la mejor canción original, y la película, el de mejor documental.',
            'El flamenco siempre ha hablado de lo que pasa en casa: ausencias, celos, deudas, muertes. Lo hacía sin dar nombres, y esa distancia permitía que cualquiera se metiera en la letra como si fuera suya.',
            'Ahora, entre documentales, entrevistas y redes, muchas veces conocemos también los nombres. La canción gana peso, pero quizá deja menos sitio para quien escucha.',
            '¿Dónde está para vosotros el límite entre compartir una herida y exponerla?'
        ].join('\n\n')
    },
    {
        title: '¿Qué oímos cuando no sabemos quién canta?',
        content: [
            'Casi nunca llegamos a una canción con los oídos limpios. Antes de que suene ya sabemos quién la firma, de qué año es, qué portada lleva y, a menudo, qué deberíamos opinar. A un nombre grande le buscamos el acierto; a uno desconocido, el fallo.',
            'El Velo quita ese apoyo: primero la canción, después el nombre. Sin referencias, la atención se va a otras cosas, como una respiración antes del cante, una palma que entra tarde o un bajo que lo sostiene todo sin que nadie lo mencione. Y aparece una duda más incómoda: si me gusta de verdad o si solo estoy intentando adivinar.',
            'No se trata de escuchar siempre a ciegas. Saber de dónde viene un cante ayuda a entenderlo. Pero conviene comprobar de vez en cuando cuánto de nuestro gusto es realmente nuestro.',
            '¿Os ha cambiado alguna canción al descubrir de quién era? ¿A mejor o a peor?'
        ].join('\n\n')
    }
]);

// Una pista por día, sin repetir artista en todo el tramo.
const PISTAS = Object.freeze([
    { fecha: '2026-12-22', artist: 'Lole y Manuel', title: 'Tu mirá' },
    { fecha: '2026-12-23', artist: "Derby Motoreta's Burrito Kachimba", title: 'El salto del gitano' },
    { fecha: '2026-12-24', artist: 'Diego Carrasco', title: 'Nana de colores' },
    { fecha: '2026-12-25', artist: 'Peret', title: 'Canta y sé feliz' },
    { fecha: '2026-12-26', artist: 'Buika', title: 'Mi niña Lola' },
    { fecha: '2026-12-27', artist: 'Triana', title: 'Abre la puerta' },
    { fecha: '2026-12-28', artist: 'Mayte Martín', title: 'Por la mar chica del puerto' },
    { fecha: '2026-12-29', artist: 'María José Llergo', title: 'Niña de las dunas' },
    { fecha: '2026-12-30', artist: 'Pata Negra', title: 'Blues de la frontera' },
    { fecha: '2026-12-31', artist: 'Ketama', title: 'No estamos lokos' },
    { fecha: '2027-01-01', artist: 'Ray Heredia', title: 'Alegría de vivir' },
    { fecha: '2027-01-02', artist: 'Vicente Amigo', title: 'Ciudad de las ideas' },
    { fecha: '2027-01-03', artist: 'Gato Pérez', title: 'Gitanitos y morenos' },
    { fecha: '2027-01-04', artist: 'Califato ¾', title: 'Te quiero y lo çabê' },
    { fecha: '2027-01-05', artist: 'Remedios Amaya', title: 'Turu turai' },
    { fecha: '2027-01-06', artist: 'Michel Camilo & Tomatito', title: 'La vacilona' },
    { fecha: '2027-01-07', artist: 'Ángeles Toledano', title: 'Mamá, tenías razón' },
    { fecha: '2027-01-08', artist: 'Kiko Veneno', title: 'Echo de menos' },
    { fecha: '2027-01-09', artist: 'Manzanita', title: 'Verde' },
    { fecha: '2027-01-10', artist: 'José Mercé', title: 'Aire' },
    { fecha: '2027-01-11', artist: 'Rocío Márquez', title: 'Firmamento' },
    { fecha: '2027-01-12', artist: 'Radio Tarifa', title: 'Rumba argelina' },
    { fecha: '2027-01-13', artist: 'Bambino', title: 'Voy a perder la cabeza por tu amor' },
    { fecha: '2027-01-14', artist: 'María Terremoto', title: 'Luz en los balcones' },
    { fecha: '2027-01-15', artist: 'Niña Pastori', title: 'Cai' }
]);

module.exports = { DEBATES, PISTAS };
