import { useState, useRef, useEffect } from 'react';
import { FontAwesomeIcon, faXmark } from '../utils/Icons';
import type { LayerDockItem } from './Footer';

interface AttributeTableSimpleProps {
    layers: LayerDockItem[];
    onClose: () => void;
}

const AttributeTableSimple = ({ layers, onClose }: AttributeTableSimpleProps) => {
    const geojsonLayers = layers.filter(l => l.file && (l.type === 'geojson' || !l.type));
    const [activeTab, setActiveTab] = useState(geojsonLayers[0]?.id ?? '');
    const [features, setFeatures] = useState<Record<string, any[]>>({});
    const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());
    const loadedRef = useRef<Set<string>>(new Set());

    const loadLayer = async (id: string) => {
        const layer = layers.find(l => l.id === id);
        if (!layer?.file || loadedRef.current.has(id)) return;
        loadedRef.current.add(id);
        setLoadingIds(prev => new Set(prev).add(id));
        try {
            const res = await fetch(`${import.meta.env.BASE_URL}Produtos/${layer.file}`);
            const json = await res.json();
            setFeatures(prev => ({ ...prev, [id]: json.features ?? [] }));
        } catch {
            setFeatures(prev => ({ ...prev, [id]: [] }));
            loadedRef.current.delete(id);
        } finally {
            setLoadingIds(prev => { const s = new Set(prev); s.delete(id); return s; });
        }
    };

    useEffect(() => {
        if (activeTab) loadLayer(activeTab);
    }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

    const activeFeatures = features[activeTab];
    const rows = activeFeatures?.map(f => f.properties ?? {}) ?? [];
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const isLoading = loadingIds.has(activeTab);

    return (
        /* Backdrop */
        <div
            className="fixed inset-0 z-40 flex justify-end"
            style={{ background: 'rgba(0,0,0,0.18)', backdropFilter: 'blur(2px)' }}
            onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
        >
            {/* Panel */}
            <div className="relative flex flex-col bg-white h-full shadow-2xl"
                style={{ width: 'min(620px, 90vw)' }}>

                {/* Header */}
                <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-200 shrink-0 bg-gray-50">
                    <span className="text-sm font-semibold text-gray-800 flex-1">Tabela de Atributos</span>
                    <button
                        onClick={onClose}
                        className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                        <FontAwesomeIcon icon={faXmark} className="text-sm" />
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex items-center border-b border-gray-200 shrink-0 overflow-x-auto bg-white">
                    {geojsonLayers.map(layer => (
                        <button
                            key={layer.id}
                            onClick={() => setActiveTab(layer.id)}
                            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${activeTab === layer.id
                                ? 'border-blue-500 text-blue-600 bg-blue-50'
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                                }`}
                        >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: layer.color }} />
                            {layer.label}
                        </button>
                    ))}
                </div>

                {/* Table */}
                <div className="flex-1 overflow-auto">
                    {isLoading ? (
                        <div className="flex items-center justify-center h-full text-sm text-gray-400">Carregando...</div>
                    ) : !activeFeatures ? (
                        <div className="flex items-center justify-center h-full text-sm text-gray-400">Selecione uma aba</div>
                    ) : activeFeatures.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-sm text-gray-400">Sem feições nesta camada</div>
                    ) : (
                        <table className="min-w-full text-xs border-collapse">
                            <thead className="sticky top-0 z-10">
                                <tr className="bg-gray-50">
                                    <th className="px-3 py-1.5 text-left font-semibold text-gray-400 border-b border-gray-200 w-10">#</th>
                                    {cols.map(col => (
                                        <th key={col} className="px-3 py-1.5 text-left font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">
                                            {col}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, i) => (
                                    <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/60'}>
                                        <td className="px-3 py-1 text-gray-400 border-b border-gray-100">{i + 1}</td>
                                        {cols.map(col => (
                                            <td key={col} className="px-3 py-1 text-gray-700 border-b border-gray-100 whitespace-nowrap"
                                                style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {row[col] == null ? '' : String(row[col])}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                {/* Footer count */}
                {rows.length > 0 && (
                    <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/80 shrink-0">
                        <span className="text-[11px] text-gray-400">{rows.length} feição{rows.length !== 1 ? 'ões' : ''}</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AttributeTableSimple;
