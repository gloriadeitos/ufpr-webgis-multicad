/**
 * Adiciona propriedade `fachadas` (array de caminhos relativos) às feições do
 * ippuc_lotes.geojson cujo gtm_cod_lote corresponde a arquivos em /public/Produtos/Fachadas/.
 *
 * Uso: node scripts/add-fachadas.mjs
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Mapeamento: gtm_cod_lote (string) → array de nomes de arquivo (sem prefixo de pasta)
const FACHADAS_MAP = {
    '84135': ['34-84135.jpg', '34-84135-02.jpg'],
    '84136': ['35-84136.jpg'],
    '84138': ['17-84138.jpg'],
    '84139': ['18-84139.jpg'],
    '84140': ['19-84140.jpg'],
    '84141': ['20-84141.jpg'],
    '84142': ['21-84142.jpg'],
    '84143': ['22-84143.jpg'],
    '84144': ['23-84144.jpg'],
    '84145': ['24-84145.jpg', '24-84145-02.jpg'],
    '84146': ['25-84146.jpg'],
    '84147': ['26-84147.jpg', '26-84147-02.jpg', '26-84147-03.jpg', '26-84147-04.jpg'],
    '84148': ['27-84148.jpg'],
    '84149': ['28-84149.jpg'],
    '84150': ['29-84150.jpg', '29-84150-02.jpg'],
    '84151': ['30-84151.jpg'],
    '84152': ['31-84152.jpg'],
    '84153': ['32-84153.jpg'],
    '84154': ['33-84154.jpg'],
    '84155': ['16-84155.jpg', '16-84155-02.jpg', '16-84155-03.jpg', '16-84155-04.jpg', '16-84155-05.jpg'],
    '84156': ['15-84156.jpg', '15-84156-02.jpg', '15-84156-03.jpg'],
    '84159': ['02-84159.jpg'],
    '84160': ['03-84160.jpg'],
    '84161': ['04-84161.jpg'],
    '84162': ['05-84162.jpg'],
    '84163': ['06-84163.jpg'],
    '84164': ['07-84164.jpg', '07-84164-02.jpg'],
    '84165': ['08-84165.jpg'],
    '84166': ['09-84166.jpg'],
    '84167': ['10-84167.jpg'],
    '84168': ['11-84168.jpg'],
    '84169': ['12-84169.jpg'],
    '84170': ['13-84170.jpg'],
    '84171': ['14-84171.jpg'],
    '84172': ['01-84172-360924.jpg'],
    '360924': ['01-84172-360924.jpg'],
};

const geojsonPath = join(__dirname, '../public/Produtos/ippuc_lotes.geojson');
const geojson = JSON.parse(readFileSync(geojsonPath, 'utf8'));

let updated = 0;
for (const feature of geojson.features) {
    const codLote = String(feature.properties.gtm_cod_lote ?? '');
    const files = FACHADAS_MAP[codLote];
    if (files) {
        feature.properties.fachadas = files.map(f => `Fachadas/${f}`);
        updated++;
    } else {
        // Remove propriedade antiga se existir e não tiver match
        delete feature.properties.fachadas;
    }
}

writeFileSync(geojsonPath, JSON.stringify(geojson), 'utf8');
console.log(`✅ ${updated} feições atualizadas com fachadas em ${geojsonPath}`);
