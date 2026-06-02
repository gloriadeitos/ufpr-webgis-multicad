import { readFileSync, writeFileSync } from 'fs';

const base = new URL('../public/Produtos/', import.meta.url).pathname.slice(1).replace(/\//g, '/');

function parseCoord(str) {
    const clean = str.replace(/\./g, '');
    const neg = clean.startsWith('-');
    const digits = neg ? clean.slice(1) : clean;
    const val = parseFloat(digits.slice(0, 2) + '.' + digits.slice(2));
    return neg ? -val : val;
}

const lines = readFileSync(base + 'Pontos.csv', 'utf8').split('\n').filter(l => l.trim());
const headers = lines[0].split(',');
const iLon = headers.indexOf('Longitude');
const iLat = headers.indexOf('Latitude');
const iElev = headers.indexOf('Elevation');
const iType = headers.indexOf('Type');
const iName = headers.indexOf('Name');

const rows = lines.slice(1).map(l => l.split(','));
const points = rows.filter(r => r.length > iLat).map(r => ({
    name: r[iName].trim(),
    type: r[iType].trim(),
    lon: parseCoord(r[iLon].trim()),
    lat: parseCoord(r[iLat].trim()),
    elev: parseFloat(r[iElev].trim()),
}));

function makeGJ(pts) {
    return JSON.stringify({
        type: 'FeatureCollection',
        features: pts.map(p => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [p.lon, p.lat, p.elev] },
            properties: { Name: p.name, Type: p.type, Elevation: p.elev },
        })),
    }, null, 2);
}

writeFileSync(base + 'pontos_controle.geojson', makeGJ(points.filter(p => p.type === 'Control Point')));
writeFileSync(base + 'pontos_apoio.geojson', makeGJ(points.filter(p => p.type === 'Check Point')));

// KML
const kmlFeatures = points.map(p => {
    const color = p.type === 'Control Point' ? 'ff2255ff' : 'ff00aaff';
    return `  <Placemark>
    <name>${p.name}</name>
    <description>${p.type}</description>
    <Style><IconStyle><color>${color}</color><scale>1.0</scale></IconStyle></Style>
    <Point><coordinates>${p.lon},${p.lat},${p.elev}</coordinates></Point>
  </Placemark>`;
}).join('\n');

const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>Pontos de Levantamento</name>
  <description>Pontos de Controle e Apoio - UFPR CTM</description>
${kmlFeatures}
</Document>
</kml>`;

writeFileSync(base + 'doc.kml', kml);

console.log(`Control Points: ${points.filter(p => p.type === 'Control Point').length}`);
console.log(`Check Points: ${points.filter(p => p.type === 'Check Point').length}`);
console.log('Sample lon/lat:', points[0].lon, points[0].lat);
