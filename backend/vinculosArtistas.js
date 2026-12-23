const { slugify } = require('./archivoUtils');
const { ORIGENES } = require('./origenesArtistas');

/**
 * Vínculos entre artistas de El Archivo que constan en una fuente.
 *
 * Cada línea dice qué los une con una frase que se puede comprobar en `articulo`: el artículo de Wikipedia
 * de ese artista, el mismo que cita `origenesArtistas.js`. Se revisaron el 23/12/2026.
 *
 * Aquí no entra nada deducido. Que dos discos compartan género, época o provincia es una afinidad, la
 * calcula `relacionadosService.js` y nunca se presenta como influencia. Tampoco entran las menciones de
 * pasada, como haber coincidido en un festival.
 */

const CLASES = Object.freeze(['colaboracion', 'grupo', 'familia', 'influencia']);

const VINCULOS = Object.freeze([
    // Cante y toque.
    { artistas: ['Camarón de la Isla', 'Paco de Lucía'], clase: 'colaboracion', texto: 'Grabaron nueve discos juntos entre 1969 y 1977.', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Tomatito'], clase: 'colaboracion', texto: 'Tomatito fue el acompañante definitivo de Camarón a la guitarra.', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Alameda'], clase: 'colaboracion', texto: 'El grupo Alameda participó en «La leyenda del tiempo».', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Kiko Veneno'], clase: 'colaboracion', texto: 'Kiko Veneno participó en «La leyenda del tiempo» y es autor de «Volando voy».', articulo: 'Kiko Veneno' },
    { artistas: ['Camarón de la Isla', 'Raimundo Amador'], clase: 'colaboracion', texto: 'Raimundo Amador participó en «La leyenda del tiempo» y «Soy gitano».', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Diego Carrasco'], clase: 'colaboracion', texto: 'Diego Carrasco participó en «La leyenda del tiempo».', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Vicente Amigo'], clase: 'colaboracion', texto: 'Vicente Amigo tocó la guitarra en «Soy gitano».', articulo: 'Camarón de la Isla' },
    { artistas: ['Camarón de la Isla', 'Remedios Amaya'], clase: 'influencia', texto: 'Camarón fue el referente musical de Remedios Amaya y uno de sus principales apoyos.', articulo: 'Remedios Amaya' },
    { artistas: ['Paco de Lucía', 'Manolo Sanlúcar'], clase: 'colaboracion', texto: 'Manolo Sanlúcar participó en el disco «Zyryab».', articulo: 'Paco de Lucía' },
    { artistas: ['Paco de Lucía', 'El Lebrijano'], clase: 'colaboracion', texto: 'Paco de Lucía acompañó a El Lebrijano a la guitarra en varios discos.', articulo: 'Paco de Lucía' },
    { artistas: ['Paco de Lucía', 'Tomatito'], clase: 'colaboracion', texto: 'Tomatito participó en el disco «Cositas buenas».', articulo: 'Paco de Lucía' },
    { artistas: ['Paco de Lucía', 'Diego El Cigala'], clase: 'colaboracion', texto: 'Diego El Cigala participó en el disco «Cositas buenas».', articulo: 'Paco de Lucía' },
    { artistas: ['Paco de Lucía', 'Vicente Amigo'], clase: 'colaboracion', texto: 'Paco de Lucía toca en «Querido Metheny», de Vicente Amigo.', articulo: 'Paco de Lucía' },
    { artistas: ['Paco de Lucía', 'Miguel Poveda'], clase: 'colaboracion', texto: 'Paco de Lucía colaboró en «arteSano», de Miguel Poveda.', articulo: 'Miguel Poveda' },
    { artistas: ['Paco de Lucía', 'José Mercé'], clase: 'colaboracion', texto: 'Paco de Lucía tocó la guitarra en el primer disco de José Mercé.', articulo: 'José Mercé' },
    { artistas: ['Enrique Morente', 'Soleá Morente'], clase: 'familia', texto: 'Soleá Morente es hija de Enrique Morente.', articulo: 'Soleá Morente' },
    { artistas: ['Enrique Morente', 'Estrella Morente'], clase: 'familia', texto: 'Estrella Morente es hija de Enrique Morente y participó en «Omega».', articulo: 'Estrella Morente' },
    { artistas: ['Enrique Morente', 'Kiki Morente'], clase: 'familia', texto: 'Kiki Morente es hijo de Enrique Morente.', articulo: 'Enrique Morente' },
    { artistas: ['Estrella Morente', 'Soleá Morente'], clase: 'familia', texto: 'Estrella y Soleá Morente son hermanas.', articulo: 'Soleá Morente' },
    { artistas: ['Estrella Morente', 'Kiki Morente'], clase: 'familia', texto: 'Estrella y Kiki Morente son hermanos.', articulo: 'Soleá Morente' },
    { artistas: ['Soleá Morente', 'Kiki Morente'], clase: 'familia', texto: 'Soleá y Kiki Morente son hermanos.', articulo: 'Soleá Morente' },
    { artistas: ['Enrique Morente', 'Vicente Amigo'], clase: 'colaboracion', texto: 'Vicente Amigo colaboró en «Omega».', articulo: 'Enrique Morente' },
    { artistas: ['Enrique Morente', 'Tomatito'], clase: 'colaboracion', texto: 'Tomatito colaboró en «Omega».', articulo: 'Enrique Morente' },
    { artistas: ['Enrique Morente', 'Pepe Habichuela'], clase: 'colaboracion', texto: 'Pepe Habichuela lo acompañó a la guitarra en «Allegro soleá».', articulo: 'Enrique Morente' },
    { artistas: ['Enrique Morente', 'Chambao'], clase: 'colaboracion', texto: 'Enrique Morente canta en «Respira», de Chambao.', articulo: 'Enrique Morente' },
    { artistas: ['Enrique Morente', 'Los Planetas'], clase: 'colaboracion', texto: 'Enrique Morente canta en «La leyenda del espacio», de Los Planetas.', articulo: 'Enrique Morente' },
    { artistas: ['Enrique Morente', 'Los Evangelistas'], clase: 'influencia', texto: 'Los Evangelistas grabaron un disco de homenaje a Enrique Morente.', articulo: 'Los Planetas' },
    { artistas: ['Enrique Morente', 'Manzanita'], clase: 'colaboracion', texto: 'Manzanita acompañó de niño a Enrique Morente en sus giras.', articulo: 'Manzanita' },
    { artistas: ['Manolo Sanlúcar', 'Carmen Linares'], clase: 'colaboracion', texto: 'Carmen Linares canta en «Locura de brisa y trino», de Manolo Sanlúcar.', articulo: 'Manolo Sanlúcar' },
    { artistas: ['Manolo Sanlúcar', 'El Lebrijano'], clase: 'colaboracion', texto: 'El Lebrijano canta en «Ven y sígueme», de Manolo Sanlúcar.', articulo: 'Manolo Sanlúcar' },
    { artistas: ['Manolo Sanlúcar', 'Vicente Amigo'], clase: 'influencia', texto: 'Vicente Amigo fue alumno de Manolo Sanlúcar.', articulo: 'Vicente Amigo' },
    { artistas: ['Manolo Sanlúcar', 'José Mercé'], clase: 'colaboracion', texto: 'Manolo Sanlúcar tocó la guitarra en el primer disco de José Mercé.', articulo: 'José Mercé' },
    { artistas: ['Manolo Sanlúcar', 'Miguel Poveda'], clase: 'colaboracion', texto: 'Manolo Sanlúcar colaboró en «arteSano», de Miguel Poveda.', articulo: 'Miguel Poveda' },
    { artistas: ['José Mercé', 'Moraíto'], clase: 'colaboracion', texto: 'Moraíto acompañó a José Mercé a la guitarra hasta 2011.', articulo: 'José Mercé' },
    { artistas: ['José Mercé', 'Tomatito'], clase: 'colaboracion', texto: 'Tomatito colaboró en «Verde junco», de José Mercé.', articulo: 'José Mercé' },
    { artistas: ['José Mercé', 'Vicente Amigo'], clase: 'colaboracion', texto: 'Vicente Amigo produjo «Del amanecer...», de José Mercé.', articulo: 'José Mercé' },
    { artistas: ['Miguel Poveda', 'Moraíto'], clase: 'colaboracion', texto: 'Moraíto tocó la guitarra en «Viento del este», de Miguel Poveda.', articulo: 'Miguel Poveda' },
    { artistas: ['Miguel Poveda', 'Pepe Habichuela'], clase: 'colaboracion', texto: 'Pepe Habichuela tocó la guitarra en «Viento del este», de Miguel Poveda.', articulo: 'Miguel Poveda' },
    { artistas: ['Miguel Poveda', 'Martirio'], clase: 'colaboracion', texto: 'Presentaron juntos el espectáculo «Romance de valentía».', articulo: 'Miguel Poveda' },
    { artistas: ['Miguel Poveda', 'Las Migas'], clase: 'colaboracion', texto: 'Miguel Poveda puso voz a un tema de Las Migas.', articulo: 'Las Migas' },
    { artistas: ['Miguel Poveda', 'La Shica'], clase: 'colaboracion', texto: 'Miguel Poveda canta en «Dos carnes paralelas», de La Shica.', articulo: 'La Shica' },
    { artistas: ['Vicente Amigo', 'Remedios Amaya'], clase: 'colaboracion', texto: 'Vicente Amigo produjo y compuso «Me voy contigo», de Remedios Amaya.', articulo: 'Vicente Amigo' },
    { artistas: ['Vicente Amigo', 'Estrella Morente'], clase: 'colaboracion', texto: 'Estrella Morente colaboró en «Paseo de Gracia», de Vicente Amigo.', articulo: 'Vicente Amigo' },
    { artistas: ['Vicente Amigo', 'Niña Pastori'], clase: 'colaboracion', texto: 'Niña Pastori colaboró en «Paseo de Gracia», de Vicente Amigo.', articulo: 'Vicente Amigo' },
    { artistas: ['Vicente Amigo', 'Diego El Cigala'], clase: 'colaboracion', texto: 'Vicente Amigo tocó la guitarra en «Entre vareta y canasta», de Diego El Cigala.', articulo: 'Diego El Cigala' },
    { artistas: ['Vicente Amigo', 'José El Francés'], clase: 'colaboracion', texto: 'Vicente Amigo colaboró en «Alma», de José El Francés.', articulo: 'José El Francés' },
    { artistas: ['Diego Carrasco', 'Moraíto'], clase: 'colaboracion', texto: 'Moraíto colaboró en «Voz de referencia», de Diego Carrasco.', articulo: 'Diego Carrasco' },
    { artistas: ['Diego Carrasco', 'Raimundo Amador'], clase: 'colaboracion', texto: 'Raimundo Amador colaboró en «Voz de referencia», de Diego Carrasco.', articulo: 'Diego Carrasco' },
    { artistas: ['Diego Carrasco', 'Navajita Plateá'], clase: 'familia', texto: 'Curro, guitarrista de Navajita Plateá, es sobrino de Diego Carrasco.', articulo: 'Navajita Plateá' },
    { artistas: ['Diego Carrasco', 'Los Delinqüentes'], clase: 'colaboracion', texto: 'Diego Carrasco colaboró en «Recuerdos garrapateros de la flama y el carril».', articulo: 'Los Delinqüentes' },
    { artistas: ['Diego Carrasco', 'Juanito Makandé'], clase: 'colaboracion', texto: "Juanito Makandé participó en «No m'arrecojo», de Diego Carrasco.", articulo: 'Diego Carrasco' },
    { artistas: ['Tomatito', 'Las Migas'], clase: 'colaboracion', texto: 'Tomatito colaboró en «Libres», de Las Migas.', articulo: 'Las Migas' },
    { artistas: ['Estrella Morente', 'Las Migas'], clase: 'colaboracion', texto: 'Estrella Morente colaboró en «Libres», de Las Migas.', articulo: 'Las Migas' },
    { artistas: ['Tomatito', 'Diego El Cigala'], clase: 'colaboracion', texto: 'Tomatito colaboró en «Undebel», de Diego El Cigala.', articulo: 'Diego El Cigala' },

    // Rock andaluz y nuevo flamenco.
    { artistas: ['Smash', 'Lole y Manuel'], clase: 'grupo', texto: 'Manuel Molina cantó con Smash antes de formar Lole y Manuel.', articulo: 'Smash' },
    { artistas: ['Lole y Manuel', 'Estrella Morente'], clase: 'influencia', texto: 'El cante de Lole ha influido en el de Estrella Morente.', articulo: 'Lole y Manuel' },
    { artistas: ['Lole y Manuel', 'Niña Pastori'], clase: 'influencia', texto: 'El cante de Lole ha influido en el de Niña Pastori.', articulo: 'Lole y Manuel' },
    { artistas: ['Lole y Manuel', 'Mayte Martín'], clase: 'influencia', texto: 'El cante de Lole ha influido en el de Mayte Martín.', articulo: 'Lole y Manuel' },
    { artistas: ['Triana', 'Lole y Manuel'], clase: 'influencia', texto: 'Lole y Manuel versionaron a Triana.', articulo: 'Triana' },
    { artistas: ['Triana', 'Medina Azahara'], clase: 'influencia', texto: 'Triana es una de las mayores influencias de Medina Azahara.', articulo: 'Medina Azahara' },
    { artistas: ['Triana', 'José Mercé'], clase: 'influencia', texto: 'José Mercé versionó a Triana.', articulo: 'Triana' },
    { artistas: ['Medina Azahara', 'Las Grecas'], clase: 'influencia', texto: 'Medina Azahara versionó «Te estoy amando locamente», de Las Grecas.', articulo: 'Medina Azahara' },
    { artistas: ['Raimundo Amador', 'Pata Negra'], clase: 'grupo', texto: 'Raimundo Amador fundó Pata Negra con su hermano Rafael.', articulo: 'Raimundo Amador' },
    { artistas: ['Raimundo Amador', 'Kiko Veneno'], clase: 'grupo', texto: 'Kiko Veneno, Raimundo y Rafael Amador formaron el grupo Veneno.', articulo: 'Raimundo Amador' },
    { artistas: ['Kiko Veneno', 'Pata Negra'], clase: 'grupo', texto: 'Los hermanos Amador, de Pata Negra, tocaron con Kiko Veneno en el grupo Veneno.', articulo: 'Martirio' },
    { artistas: ['Kiko Veneno', 'Martirio'], clase: 'colaboracion', texto: 'Kiko Veneno produjo el primer disco de Martirio y le escribió canciones.', articulo: 'Kiko Veneno' },
    { artistas: ['Raimundo Amador', 'Martirio'], clase: 'grupo', texto: 'Martirio entró en el grupo Veneno, con Raimundo Amador.', articulo: 'Martirio' },
    { artistas: ['Raimundo Amador', 'Manzanita'], clase: 'colaboracion', texto: 'Raimundo Amador acompañó a Manzanita en «Gitano cubano».', articulo: 'Manzanita' },
    { artistas: ['Ketama', 'Ray Heredia'], clase: 'grupo', texto: 'Ray Heredia fue uno de los fundadores de Ketama.', articulo: 'Ketama' },
    { artistas: ['Ketama', 'Pepe Habichuela'], clase: 'familia', texto: 'Josemi Carmona, de Ketama, es hijo de Pepe Habichuela.', articulo: 'Pepe Habichuela' },
    { artistas: ['Ketama', 'La Barbería del Sur'], clase: 'grupo', texto: 'Josemi Carmona pasó por La Barbería del Sur antes de entrar en Ketama.', articulo: 'Ketama' },
    { artistas: ['Ketama', 'Michel Camilo'], clase: 'colaboracion', texto: "Michel Camilo colaboró en «Pa' gente con alma», de Ketama.", articulo: 'Ketama' },
    { artistas: ['Ketama', 'José El Francés'], clase: 'colaboracion', texto: "José El Francés colaboró en «Pa' gente con alma», de Ketama.", articulo: 'Ketama' },
    { artistas: ['José El Francés', 'Niña Pastori'], clase: 'colaboracion', texto: 'Niña Pastori colaboró en «Alma», de José El Francés.', articulo: 'José El Francés' },
    { artistas: ['Camarón de la Isla', 'Niña Pastori'], clase: 'colaboracion', texto: 'Camarón presentó a Niña Pastori en Cádiz y le pidió que cantara con él.', articulo: 'Niña Pastori' },
    { artistas: ['Navajita Plateá', 'Pata Negra'], clase: 'colaboracion', texto: 'Navajita Plateá acompañó a Pata Negra en una gira.', articulo: 'Navajita Plateá' },
    { artistas: ['Martirio', 'Chano Domínguez'], clase: 'colaboracion', texto: 'Chano Domínguez ha colaborado de forma habitual con Martirio.', articulo: 'Chano Domínguez' },

    // Rumba.
    { artistas: ['Las Grecas', 'Los Chunguitos'], clase: 'influencia', texto: 'Las Grecas versionaron «Dame veneno», de Los Chunguitos.', articulo: 'Las Grecas' },
    { artistas: ['Las Grecas', 'Pony Bravo'], clase: 'influencia', texto: 'Pony Bravo versionó a Las Grecas.', articulo: 'Las Grecas' },
    { artistas: ['Las Grecas', 'Rosalía'], clase: 'influencia', texto: 'Rosalía versionó «Te estoy amando locamente», de Las Grecas.', articulo: 'Las Grecas' },
    { artistas: ['Las Grecas', 'Soleá Morente'], clase: 'influencia', texto: 'Las Grecas son una de las influencias de «Ole Lorelei», de Soleá Morente.', articulo: 'Soleá Morente' },
    { artistas: ['Los Chunguitos', 'Rosalía'], clase: 'influencia', texto: 'Rosalía versionó «Me quedo contigo», de Los Chunguitos.', articulo: 'Rosalía' },
    { artistas: ['Bambino', 'Camarón de la Isla'], clase: 'influencia', texto: 'Bambino influyó en Camarón de la Isla.', articulo: 'Bambino' },
    { artistas: ['Bambino', 'José Mercé'], clase: 'influencia', texto: 'Bambino influyó en José Mercé.', articulo: 'Bambino' },
    { artistas: ['Bambino', 'Los Planetas'], clase: 'influencia', texto: 'Los Planetas versionaron «Podría volver», de Bambino.', articulo: 'Los Planetas' },

    // Jazz.
    { artistas: ['Bebo Valdés', 'Diego El Cigala'], clase: 'colaboracion', texto: 'Grabaron juntos «Lágrimas negras».', articulo: 'Bebo Valdés' },
    { artistas: ['Bebo Valdés', 'Chano Domínguez'], clase: 'colaboracion', texto: 'Los dos participaron en la película «Calle 54».', articulo: 'Bebo Valdés' },
    { artistas: ['Bebo Valdés', 'Michel Camilo'], clase: 'colaboracion', texto: 'Los dos participaron en la película «Calle 54».', articulo: 'Bebo Valdés' },
    { artistas: ['Michel Camilo', 'Tomatito'], clase: 'colaboracion', texto: 'Han dado conciertos a dúo, con piano y guitarra.', articulo: 'Michel Camilo' },
    { artistas: ['Diego El Cigala', 'La Barbería del Sur'], clase: 'colaboracion', texto: 'David Amaya, guitarrista de La Barbería del Sur, produjo «Undebel».', articulo: 'Diego El Cigala' },

    // Mestizaje.
    { artistas: ['Chambao', 'Estrella Morente'], clase: 'colaboracion', texto: 'Estrella Morente colaboró en «Con otro aire», de Chambao.', articulo: 'Chambao' },
    { artistas: ['Chambao', 'Rosario La Tremendita'], clase: 'colaboracion', texto: 'Rosario La Tremendita trabajó como productora en «En la cresta del ahora», de Chambao.', articulo: 'Chambao' },
    { artistas: ['Ojos de Brujo', 'Pepe Habichuela'], clase: 'colaboracion', texto: 'Pepe Habichuela colaboró en «Techarí», de Ojos de Brujo.', articulo: 'Ojos de Brujo' },
    { artistas: ['Ojos de Brujo', 'Martirio'], clase: 'colaboracion', texto: 'Martirio colaboró en «Techarí», de Ojos de Brujo.', articulo: 'Ojos de Brujo' },
    { artistas: ['Ojos de Brujo', 'Chano Domínguez'], clase: 'colaboracion', texto: 'Chano Domínguez colaboró en «Aocaná», de Ojos de Brujo.', articulo: 'Ojos de Brujo' },
    { artistas: ['La Shica', 'Elbicho'], clase: 'colaboracion', texto: 'Miguel Campello, de Elbicho, canta en «Vicio», de La Shica.', articulo: 'La Shica' },
    { artistas: ['Kiko Veneno', 'Los Delinqüentes'], clase: 'grupo', texto: 'Formaron juntos el grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Kiko Veneno', 'Tomasito'], clase: 'grupo', texto: 'Formaron juntos el grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Kiko Veneno', 'Muchachito Bombo Infierno'], clase: 'grupo', texto: 'Muchachito y Kiko Veneno formaron parte del grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Los Delinqüentes', 'Muchachito Bombo Infierno'], clase: 'grupo', texto: 'Muchachito y Los Delinqüentes formaron parte del grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Los Delinqüentes', 'Tomasito'], clase: 'grupo', texto: 'Formaron juntos el grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Muchachito Bombo Infierno', 'Tomasito'], clase: 'grupo', texto: 'Muchachito y Tomasito formaron parte del grupo G5.', articulo: 'Kiko Veneno' },
    { artistas: ['Los Delinqüentes', 'Raimundo Amador'], clase: 'colaboracion', texto: 'Raimundo Amador colaboró en «El verde rebelde vuelve», de Los Delinqüentes.', articulo: 'Los Delinqüentes' },
    { artistas: ['Tomasito', 'Raimundo Amador'], clase: 'colaboracion', texto: 'Raimundo Amador colaboró en «Azalvajao», de Tomasito.', articulo: 'Tomasito' },
    { artistas: ['Las Migas', 'Silvia Pérez Cruz'], clase: 'grupo', texto: 'Silvia Pérez Cruz fue una de las fundadoras de Las Migas.', articulo: 'Silvia Pérez Cruz' },

    // Flamenco actual.
    { artistas: ['Los Planetas', 'Los Evangelistas'], clase: 'grupo', texto: 'Los Evangelistas se formaron con músicos de Los Planetas y Lagartija Nick.', articulo: 'Soleá Morente' },
    { artistas: ['Los Evangelistas', 'Soleá Morente'], clase: 'colaboracion', texto: 'Soleá Morente canta en el homenaje de Los Evangelistas a su padre.', articulo: 'Los Planetas' },
    { artistas: ['Los Evangelistas', 'Carmen Linares'], clase: 'colaboracion', texto: 'Carmen Linares canta en el homenaje de Los Evangelistas a Enrique Morente.', articulo: 'Los Planetas' },
    { artistas: ['Los Planetas', 'Niño de Elche'], clase: 'grupo', texto: 'Grabaron juntos el disco «Fuerza nueva».', articulo: 'Niño de Elche' },
    { artistas: ['Kiko Veneno', 'Niño de Elche'], clase: 'colaboracion', texto: 'Niño de Elche colaboró en un disco de Kiko Veneno.', articulo: 'Kiko Veneno' },
    { artistas: ['Guitarricadelafuente', 'Niño de Elche'], clase: 'colaboracion', texto: 'Grabaron juntos «Cerrado por derribo».', articulo: 'Guitarricadelafuente' },
    { artistas: ['C. Tangana', 'Niño de Elche'], clase: 'colaboracion', texto: 'Niño de Elche canta en «Tú me dejaste de querer», de C. Tangana.', articulo: 'C. Tangana' },
    { artistas: ['C. Tangana', 'Gipsy Kings'], clase: 'colaboracion', texto: 'Gipsy Kings participó en «El madrileño», de C. Tangana.', articulo: 'C. Tangana' },
    { artistas: ['C. Tangana', 'Kiko Veneno'], clase: 'colaboracion', texto: 'Kiko Veneno participó en «El madrileño», de C. Tangana.', articulo: 'C. Tangana' },
    { artistas: ['C. Tangana', 'Rosalía'], clase: 'colaboracion', texto: 'C. Tangana es coautor de «Malamente», de Rosalía.', articulo: 'C. Tangana' },
    { artistas: ['C. Tangana', 'Yerai Cortés'], clase: 'colaboracion', texto: 'C. Tangana dirigió la película «La guitarra flamenca de Yerai Cortés».', articulo: 'C. Tangana' },
    { artistas: ['C. Tangana', 'La Tania'], clase: 'colaboracion', texto: 'Compusieron «Los almendros» con Yerai Cortés.', articulo: 'C. Tangana' },
    { artistas: ['Rosalía', 'Camarón de la Isla'], clase: 'influencia', texto: 'Conocer los discos de Camarón despertó el interés de Rosalía por los escenarios.', articulo: 'Rosalía' },
    { artistas: ['Rosalía', 'Estrella Morente'], clase: 'colaboracion', texto: 'Estrella Morente participa en «Lux», de Rosalía.', articulo: 'Rosalía' },
    { artistas: ['Rosalía', 'Silvia Pérez Cruz'], clase: 'colaboracion', texto: 'Silvia Pérez Cruz participa en «Lux», de Rosalía.', articulo: 'Rosalía' },
    { artistas: ['Rosalía', 'Israel Fernández'], clase: 'colaboracion', texto: 'Rosalía colaboró en la edición en vinilo de «La inocencia», de Israel Fernández.', articulo: 'Israel Fernández' },
    { artistas: ['Queralt Lahoz', 'Enrique Morente'], clase: 'influencia', texto: 'Queralt Lahoz cita a Enrique Morente entre sus influencias.', articulo: 'Queralt Lahoz' },
    { artistas: ['Queralt Lahoz', 'Camarón de la Isla'], clase: 'influencia', texto: 'Queralt Lahoz cita a Camarón entre sus influencias.', articulo: 'Queralt Lahoz' },
    { artistas: ['Queralt Lahoz', 'Niña Pastori'], clase: 'influencia', texto: 'Queralt Lahoz cita a Niña Pastori entre sus influencias.', articulo: 'Queralt Lahoz' },
    { artistas: ['Queralt Lahoz', 'Estrella Morente'], clase: 'influencia', texto: 'Queralt Lahoz cita a Estrella Morente entre sus influencias.', articulo: 'Queralt Lahoz' },
    { artistas: ['Queralt Lahoz', 'Califato ¾'], clase: 'colaboracion', texto: 'Grabaron juntos «Tó ba a çalîh bien mamá».', articulo: 'Queralt Lahoz' },
    { artistas: ["Derby Motoreta's Burrito Kachimba", 'Rocío Márquez'], clase: 'colaboracion', texto: "Rocío Márquez colaboró en «Nana del caballo grande», de Derby Motoreta's Burrito Kachimba.", articulo: "Derby Motoreta's Burrito Kachimba" },
    { artistas: ["Derby Motoreta's Burrito Kachimba", 'Kiko Veneno'], clase: 'influencia', texto: 'La banda versionó «Viejo mundo», de Kiko Veneno.', articulo: "Derby Motoreta's Burrito Kachimba" },
    { artistas: ["Derby Motoreta's Burrito Kachimba", 'Triana'], clase: 'influencia', texto: 'Triana es una de las influencias de la banda.', articulo: "Derby Motoreta's Burrito Kachimba" },
    { artistas: ["Derby Motoreta's Burrito Kachimba", 'Smash'], clase: 'influencia', texto: 'Smash es una de las influencias de la banda.', articulo: "Derby Motoreta's Burrito Kachimba" },
    { artistas: ["Derby Motoreta's Burrito Kachimba", 'Medina Azahara'], clase: 'influencia', texto: 'Medina Azahara es una de las influencias de la banda.', articulo: "Derby Motoreta's Burrito Kachimba" },
    { artistas: ['La Plazuela', 'Camarón de la Isla'], clase: 'influencia', texto: 'La Plazuela cita a Camarón entre sus referentes.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Enrique Morente'], clase: 'influencia', texto: 'La Plazuela cita a Enrique Morente entre sus referentes.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Pata Negra'], clase: 'influencia', texto: 'La Plazuela cita a Pata Negra entre sus referentes.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Ketama'], clase: 'influencia', texto: 'La Plazuela cita a Ketama entre sus referentes.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Manzanita'], clase: 'influencia', texto: 'La Plazuela empezó tocando versiones de Manzanita, entre otros.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Los Chichos'], clase: 'influencia', texto: 'La Plazuela empezó tocando versiones de Los Chichos, entre otros.', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Juanito Makandé'], clase: 'colaboracion', texto: 'Grabaron juntos «Mira la niña».', articulo: 'La Plazuela' },
    { artistas: ['La Plazuela', 'Ángeles Toledano'], clase: 'colaboracion', texto: 'Grabaron juntos «Perico el de la Tomasa (por bulerías)».', articulo: 'La Plazuela' }
]);

const sources = new Map(ORIGENES.map(({ artista, fuente }) => [artista, fuente]));
const pairKey = (left, right) => [slugify(left), slugify(right)].sort().join('|');
const linksByPair = new Map(VINCULOS.map(({ artistas, clase, texto, articulo }) => (
    [pairKey(...artistas), { clase, texto, fuente: sources.get(articulo) }]
)));

/** Vínculo documentado entre dos artistas, en cualquier orden, o `null` si no consta ninguno. */
const findLink = (left, right) => linksByPair.get(pairKey(left, right)) || null;

module.exports = { CLASES, VINCULOS, findLink };
