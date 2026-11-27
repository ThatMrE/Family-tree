/* World events shown alongside the family's timeline.
 * Each: { id, year, end?, title, text, lat?, lon?, radius? (km), kind }
 * year/end use negative numbers for BCE. Events without lat/lon are global
 * (they touch everyone alive). radius sets how close a relative must be for
 * the event to count as "nearby" in their story. Dates for deep prehistory
 * are approximate consensus figures and are labelled as such in the UI. */
(function (root) {
  const E = [
    // ---- Deep time
    { id: "sapiens", year: -300000, title: "Earliest known Homo sapiens", text: "Fossils at Jebel Irhoud, Morocco, are the oldest known members of our species (approx.).", lat: 31.9, lon: -8.9, radius: 3000, kind: "prehistory" },
    { id: "ooa", year: -60000, end: -50000, title: "Modern humans spread out of Africa", text: "Small groups cross into Arabia and move along the coasts of Asia. Nearly everyone outside Africa descends from them (approx.).", lat: 12.6, lon: 43.3, radius: 3000, kind: "prehistory" },
    { id: "sahul", year: -50000, title: "People reach Australia", text: "Seafarers cross open water to Sahul, the joined landmass of Australia and New Guinea (approx.).", lat: -15.0, lon: 133.0, radius: 3000, kind: "prehistory" },
    { id: "europe", year: -45000, title: "Modern humans arrive in Europe", text: "Early settlers at Bacho Kiro, Bulgaria, overlap with Neanderthals for several thousand years (approx.).", lat: 42.9, lon: 25.4, radius: 2500, kind: "prehistory" },
    { id: "lgm", year: -26000, end: -19000, title: "Last Glacial Maximum", text: "Ice sheets cover northern Europe and North America. People shelter in southern refuges such as Iberia and the Balkans (approx.).", lat: 56.0, lon: 10.0, radius: 3000, kind: "climate" },
    { id: "americas", year: -16000, end: -14000, title: "First people reach the Americas", text: "Groups from Beringia move south along the Pacific coast as the ice retreats (approx.).", lat: 60.0, lon: -150.0, radius: 4000, kind: "prehistory" },
    { id: "farming", year: -9500, title: "Farming begins in the Fertile Crescent", text: "Wheat, barley and herding are domesticated in the Near East; farmers later carry them into Europe (approx.).", lat: 37.0, lon: 39.0, radius: 2000, kind: "society" },
    { id: "writing", year: -3200, title: "Writing is invented in Sumer", text: "Cuneiform tablets at Uruk begin recorded history (approx.).", lat: 31.3, lon: 45.6, radius: 1500, kind: "society" },
    { id: "yamnaya", year: -3000, end: -2500, title: "Steppe herders spread across Europe", text: "Yamnaya-related people from the Pontic steppe carry horses, wheels and probably Indo-European languages west (approx.).", lat: 47.0, lon: 40.0, radius: 2500, kind: "migration" },
    { id: "pyramid", year: -2560, title: "Great Pyramid of Giza completed", text: "Built for the pharaoh Khufu (approx.).", lat: 29.98, lon: 31.13, radius: 800, kind: "society" },
    { id: "rome", year: -27, title: "Roman Empire begins", text: "Augustus becomes the first emperor; Rome rules the Mediterranean for four centuries.", lat: 41.9, lon: 12.5, radius: 2000, kind: "politics" },
    { id: "temple", year: 70, title: "Destruction of the Second Temple", text: "Rome sacks Jerusalem. The Jewish diaspora spreads across the Mediterranean and later into Europe.", lat: 31.78, lon: 35.23, radius: 1500, kind: "war" },
    { id: "romefall", year: 476, title: "Fall of the Western Roman Empire", text: "The last western emperor is deposed; Europe splits into successor kingdoms.", lat: 41.9, lon: 12.5, radius: 2000, kind: "politics" },
    { id: "vikings", year: 793, end: 1066, title: "Viking Age", text: "Norse raiders, traders and settlers reach Britain, Ireland, Russia, Iceland and North America.", lat: 60.0, lon: 10.0, radius: 2000, kind: "migration" },
    { id: "crusade", year: 1096, title: "First Crusade and the Rhineland massacres", text: "Crusaders attack Jewish communities in Mainz, Worms and Speyer on their way east.", lat: 50.0, lon: 8.27, radius: 1200, kind: "war" },
    { id: "blackdeath", year: 1347, end: 1351, title: "Black Death", text: "Plague kills between a third and half of Europe's population.", lat: 46.0, lon: 10.0, radius: 2500, kind: "disease" },
    { id: "alhambra", year: 1492, title: "Jews expelled from Spain", text: "The Alhambra Decree forces Spain's Jews to convert or leave; many settle in the Ottoman Empire, North Africa and the Netherlands.", lat: 40.0, lon: -4.0, radius: 1200, kind: "migration" },
    { id: "columbus", year: 1492, title: "Columbus reaches the Caribbean", text: "European colonization of the Americas begins, along with the exchange of crops, animals and disease.", lat: 24.0, lon: -74.5, radius: 3000, kind: "migration" },
    { id: "slavetrade", year: 1526, end: 1867, title: "Transatlantic slave trade", text: "About 12.5 million Africans are forced onto ships to the Americas; about 10.7 million survive the crossing.", lat: 8.0, lon: 0.0, radius: 3000, kind: "migration" },
    { id: "reformation", year: 1517, title: "Protestant Reformation", text: "Martin Luther's theses in Wittenberg split Western Christianity.", lat: 51.87, lon: 12.65, radius: 1500, kind: "society" },
    { id: "jamestown", year: 1607, title: "Jamestown founded", text: "The first permanent English settlement in North America, in Virginia.", lat: 37.21, lon: -76.78, radius: 600, kind: "migration" },
    { id: "thirtyyears", year: 1618, end: 1648, title: "Thirty Years' War", text: "War across the German lands kills perhaps a third of the population in some regions.", lat: 50.5, lon: 11.0, radius: 900, kind: "war" },
    { id: "khmelnytsky", year: 1648, end: 1657, title: "Khmelnytsky Uprising", text: "Cossack revolt in Ukraine; tens of thousands of Jews are killed.", lat: 49.5, lon: 31.0, radius: 800, kind: "war" },
    { id: "amrev", year: 1775, end: 1783, title: "American Revolution", text: "Thirteen colonies win independence from Britain.", lat: 39.95, lon: -75.17, radius: 1200, kind: "war" },
    { id: "firstfleet", year: 1788, title: "First Fleet reaches Australia", text: "British convict settlement at Sydney Cove begins colonization.", lat: -33.86, lon: 151.2, radius: 1500, kind: "migration" },
    { id: "frrev", year: 1789, end: 1799, title: "French Revolution", text: "The monarchy falls; ideas of citizenship and rights spread across Europe.", lat: 48.86, lon: 2.35, radius: 900, kind: "politics" },
    { id: "pale", year: 1791, end: 1917, title: "Pale of Settlement", text: "The Russian Empire confines most of its Jews to its western provinces, from Lithuania to Ukraine.", lat: 52.5, lon: 27.5, radius: 700, kind: "politics" },
    { id: "napoleon", year: 1803, end: 1815, title: "Napoleonic Wars", text: "France's wars redraw the map of Europe from Spain to Moscow.", lat: 50.0, lon: 10.0, radius: 1500, kind: "war" },
    { id: "trailoftears", year: 1830, end: 1850, title: "Indian Removal and the Trail of Tears", text: "The US forces Cherokee, Muscogee, Seminole, Chickasaw and Choctaw nations west of the Mississippi.", lat: 35.0, lon: -85.0, radius: 800, kind: "migration" },
    { id: "famine", year: 1845, end: 1852, title: "Great Famine in Ireland", text: "Potato blight kills about a million people; another million emigrate, mostly to Britain and North America.", lat: 53.2, lon: -8.0, radius: 450, kind: "disaster" },
    { id: "1848", year: 1848, end: 1849, title: "Revolutions of 1848", text: "Uprisings across Europe fail; many German liberals, the Forty-Eighters, emigrate to the United States.", lat: 50.1, lon: 8.7, radius: 1200, kind: "politics" },
    { id: "goldrush", year: 1848, end: 1855, title: "California Gold Rush", text: "About 300,000 people pour into California from around the world.", lat: 38.8, lon: -120.9, radius: 700, kind: "migration" },
    { id: "civilwar", year: 1861, end: 1865, title: "American Civil War", text: "Between 620,000 and 750,000 soldiers die; slavery is abolished in the United States in 1865.", lat: 38.0, lon: -79.0, radius: 1300, kind: "war" },
    { id: "nordic", year: 1866, end: 1915, title: "Scandinavian mass emigration", text: "Over a million Swedes and about 800,000 Norwegians leave, mostly for the American Midwest.", lat: 61.0, lon: 12.0, radius: 800, kind: "migration" },
    { id: "railroad", year: 1869, title: "First transcontinental railroad", text: "Rails meet at Promontory Summit, Utah; crossing the US drops from months to a week.", lat: 41.6, lon: -112.5, radius: 1500, kind: "society" },
    { id: "italy", year: 1880, end: 1914, title: "Great Italian emigration", text: "Poverty in the south drives about 13 million Italians abroad, to the Americas and northern Europe.", lat: 40.0, lon: 15.5, radius: 700, kind: "migration" },
    { id: "pogroms", year: 1881, end: 1884, title: "Pogroms in the Russian Empire", text: "Anti-Jewish riots and the May Laws begin an exodus of about two million Jews, mostly to the United States.", lat: 50.45, lon: 30.52, radius: 900, kind: "migration" },
    { id: "exclusion", year: 1882, title: "Chinese Exclusion Act", text: "The US bans Chinese labourers from immigrating, the first law to bar a group by nationality.", lat: 37.77, lon: -122.42, radius: 1500, kind: "politics" },
    { id: "ellis", year: 1892, end: 1924, title: "Ellis Island's peak years", text: "About 12 million immigrants are processed in New York Harbor; 1907 alone sees over a million arrivals.", lat: 40.7, lon: -74.04, radius: 300, kind: "migration" },
    { id: "kishinev", year: 1903, end: 1906, title: "Kishinev pogrom and the 1905 revolution", text: "Violence against Jews in the Russian Empire accelerates emigration.", lat: 47.0, lon: 28.86, radius: 900, kind: "war" },
    { id: "mexrev", year: 1910, end: 1920, title: "Mexican Revolution", text: "Civil war kills over a million; hundreds of thousands move north to the United States.", lat: 19.4, lon: -99.1, radius: 1500, kind: "war" },
    { id: "ww1", year: 1914, end: 1918, title: "First World War", text: "About 20 million die. Empires collapse and Atlantic migration nearly stops.", lat: 49.5, lon: 3.0, radius: 1800, kind: "war" },
    { id: "armenia", year: 1915, end: 1917, title: "Armenian genocide", text: "The Ottoman government kills an estimated 600,000 to 1.5 million Armenians; survivors scatter worldwide.", lat: 39.0, lon: 39.0, radius: 800, kind: "war" },
    { id: "greatmig", year: 1916, end: 1970, title: "The Great Migration", text: "About six million Black Americans leave the rural South for cities in the North and West.", lat: 33.0, lon: -89.5, radius: 900, kind: "migration" },
    { id: "rusrev", year: 1917, end: 1922, title: "Russian Revolution and Civil War", text: "The Bolsheviks take power; war, famine and pogroms follow across the former empire.", lat: 59.93, lon: 30.34, radius: 1800, kind: "politics" },
    { id: "flu", year: 1918, end: 1920, title: "Influenza pandemic", text: "The 1918 flu infects about a third of the world and kills 20 to 50 million people.", kind: "disease" },
    { id: "quotas", year: 1924, title: "US Immigration Act of 1924", text: "National-origin quotas sharply cut arrivals from southern and eastern Europe and ban most Asians.", lat: 38.9, lon: -77.04, radius: 4500, kind: "politics" },
    { id: "depression", year: 1929, end: 1939, title: "Great Depression", text: "After the 1929 crash, unemployment reaches a quarter of US workers; the slump spreads worldwide.", lat: 40.71, lon: -74.01, radius: 4500, kind: "society" },
    { id: "dustbowl", year: 1930, end: 1936, title: "Dust Bowl", text: "Drought and dust storms on the Great Plains drive about 2.5 million people west.", lat: 36.5, lon: -101.0, radius: 700, kind: "disaster" },
    { id: "ww2eu", year: 1939, end: 1945, title: "Second World War in Europe", text: "The deadliest war in history; about 70 to 85 million die worldwide.", lat: 51.0, lon: 15.0, radius: 2000, kind: "war" },
    { id: "holocaust", year: 1941, end: 1945, title: "The Holocaust", text: "Nazi Germany and its collaborators murder six million Jews, along with Roma, disabled people and others.", lat: 50.03, lon: 19.2, radius: 1300, kind: "war" },
    { id: "pearl", year: 1941.93, title: "Attack on Pearl Harbor", text: "Japan's attack brings the United States into the Second World War.", lat: 21.36, lon: -157.95, radius: 500, kind: "war" },
    { id: "guadalcanal", year: 1942.6, end: 1943.1, title: "Guadalcanal campaign", text: "Six months of fighting in the Solomon Islands; the first major Allied offensive against Japan.", lat: -9.6, lon: 160.15, radius: 400, kind: "war" },
    { id: "dday", year: 1944.43, title: "D-Day", text: "Allied forces land in Normandy and begin liberating Western Europe.", lat: 49.37, lon: -0.87, radius: 600, kind: "war" },
    { id: "atomic", year: 1945.6, title: "Hiroshima and Nagasaki", text: "Atomic bombs kill over 100,000 people; Japan surrenders weeks later.", lat: 34.39, lon: 132.46, radius: 900, kind: "war" },
    { id: "partition", year: 1947, title: "Partition of India", text: "About 15 million people cross the new India–Pakistan borders, one of history's largest migrations.", lat: 31.0, lon: 74.0, radius: 1200, kind: "migration" },
    { id: "israel", year: 1948, title: "State of Israel founded", text: "Holocaust survivors and Jews from Arab countries arrive; about 700,000 Palestinians flee or are expelled.", lat: 31.77, lon: 35.21, radius: 900, kind: "politics" },
    { id: "windrush", year: 1948, end: 1971, title: "The Windrush generation", text: "Caribbean migrants are invited to help rebuild Britain.", lat: 51.5, lon: -0.1, radius: 600, kind: "migration" },
    { id: "prc", year: 1949, title: "People's Republic of China founded", text: "Communist victory sends nationalists and refugees to Taiwan and Hong Kong.", lat: 39.9, lon: 116.4, radius: 2500, kind: "politics" },
    { id: "korea", year: 1950, end: 1953, title: "Korean War", text: "About three million die; the peninsula stays divided.", lat: 38.0, lon: 127.0, radius: 700, kind: "war" },
    { id: "vietnam", year: 1955, end: 1975, title: "Vietnam War", text: "After Saigon falls in 1975, over a million refugees leave Vietnam, many by boat.", lat: 16.0, lon: 107.0, radius: 1000, kind: "war" },
    { id: "spacecoast", year: 1958, end: 1972, title: "Space Race transforms Florida's Space Coast", text: "Mercury, Gemini and Apollo launches from Cape Canaveral turn Brevard County into a boom region.", lat: 28.4, lon: -80.6, radius: 150, kind: "science" },
    { id: "cuba", year: 1959, title: "Cuban Revolution", text: "Castro takes power; hundreds of thousands of Cubans go into exile, many to Miami.", lat: 23.11, lon: -82.37, radius: 600, kind: "politics" },
    { id: "nigeria", year: 1960, title: "Nigerian independence", text: "Nigeria becomes independent from Britain, one of 17 African nations to do so that year.", lat: 9.08, lon: 7.4, radius: 900, kind: "politics" },
    { id: "berlinwall", year: 1961.6, end: 1989.86, title: "The Berlin Wall", text: "East Germany walls off West Berlin, splitting families for 28 years.", lat: 52.52, lon: 13.4, radius: 300, kind: "politics" },
    { id: "hartceller", year: 1965, title: "US Immigration and Nationality Act", text: "The national-origin quotas end, opening the US to large migration from Asia, Africa and Latin America.", lat: 38.9, lon: -77.04, radius: 4500, kind: "politics" },
    { id: "biafra", year: 1967, end: 1970, title: "Nigerian Civil War", text: "An estimated 500,000 to two million people die, many of them from famine in Biafra.", lat: 6.0, lon: 7.5, radius: 700, kind: "war" },
    { id: "apollo11", year: 1969.54, title: "Apollo 11 lands on the Moon", text: "Launched from Kennedy Space Center; about 600 million people watch on television.", lat: 28.57, lon: -80.65, radius: 150, kind: "science" },
    { id: "iran", year: 1979, title: "Iranian Revolution", text: "The Shah falls; many Iranians emigrate, especially to the US and Europe.", lat: 35.69, lon: 51.39, radius: 1000, kind: "politics" },
    { id: "wallfalls", year: 1989.86, title: "Fall of the Berlin Wall", text: "The Cold War division of Europe ends.", lat: 52.52, lon: 13.4, radius: 1000, kind: "politics" },
    { id: "ussr", year: 1991.98, title: "Dissolution of the Soviet Union", text: "Fifteen countries emerge; about a million Soviet Jews emigrate in the 1990s, mostly to Israel.", lat: 55.75, lon: 37.62, radius: 2500, kind: "politics" },
    { id: "web", year: 1991, title: "The World Wide Web goes public", text: "Tim Berners-Lee's invention at CERN opens the internet to everyone.", kind: "science" },
    { id: "sept11", year: 2001.69, title: "September 11 attacks", text: "Nearly 3,000 people are killed in New York, Washington and Pennsylvania.", lat: 40.71, lon: -74.01, radius: 500, kind: "war" },
    { id: "gfc", year: 2008.7, end: 2009.5, title: "Global financial crisis", text: "The worst recession since the 1930s.", kind: "society" },
    { id: "covid", year: 2020.2, end: 2022, title: "COVID-19 pandemic", text: "Lockdowns reshape work and travel worldwide; about seven million deaths are recorded.", kind: "disease" },
    { id: "ukraine", year: 2022.15, end: 2026, title: "Russia's full-scale invasion of Ukraine", text: "Europe's largest refugee movement since the Second World War.", lat: 50.45, lon: 30.52, radius: 1000, kind: "war" },
  ];

  function haversineKm(a, b) {
    const R = 6371, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /** How long a point event stays on screen after it happens. */
  function hold(year) { return year < -1000 ? Math.max(500, Math.abs(year) * 0.06) : year < 1500 ? 40 : 2; }

  function isActive(e, y) { return y >= e.year && y <= (e.end != null ? e.end : e.year) + hold(e.year); }

  const api = { EVENTS: E, haversineKm, isActive, hold };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).history = api;
})(typeof window !== "undefined" ? window : globalThis);
