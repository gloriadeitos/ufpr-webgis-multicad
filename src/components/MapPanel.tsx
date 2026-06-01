import { useState, useRef, useEffect } from 'react';
import type { LayerConfig } from './Map';

interface MapPanelProps {
    layers: LayerConfig[];
    layerVisibility: Record<string, boolean>;
    legendVisible: boolean;
    downloadVisible: boolean;
    attrVisible?: boolean;
}

type Tab = 'legend' | 'download' | 'attr';

const sf = "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif";

// ── Attribute table inner component ──────────────────────────────────────────
const AttrContent = ({ layers }: { layers: LayerConfig[] }) => {
    const geojsonLayers = layers.filter(l => l.file && l.type !== 'tiles');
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
        <div style={{ display: 'flex', flexDirection: 'column', width: '480px', maxHeight: '360px', overflow: 'hidden' }}>
            {/* Title */}
            <div style={{
                fontSize: '10px', fontWeight: 600, letterSpacing: '0.08em',
                color: '#8e8e93', textTransform: 'uppercase',
                fontFamily: sf, padding: '10px 14px 0 14px', flexShrink: 0,
            }}>Atributos</div>
            {/* Layer sub-tabs */}
            <div style={{ display: 'flex', overflowX: 'auto', borderBottom: '1px solid rgba(0,0,0,0.08)', flexShrink: 0 }} className="scrollbar-thin">
                {geojsonLayers.map(layer => (
                    <button key={layer.id} onClick={() => setActiveTab(layer.id)} style={{
                        display: 'flex', alignItems: 'center', gap: '5px',
                        padding: '6px 12px', fontSize: '11px',
                        fontWeight: activeTab === layer.id ? 600 : 400,
                        color: activeTab === layer.id ? '#1c1c1e' : '#8e8e93',
                        background: 'none', border: 'none',
                        borderBottom: activeTab === layer.id ? '2px solid #3b82f6' : '2px solid transparent',
                        cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: sf,
                    }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: layer.color, flexShrink: 0, display: 'inline-block' }} />
                        {layer.label}
                    </button>
                ))}
            </div>
            {/* Table */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto' }} className="scrollbar-thin">
                {isLoading ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '120px', fontSize: '12px', color: '#8e8e93', fontFamily: sf }}>Carregando...</div>
                ) : !activeFeatures ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '120px', fontSize: '12px', color: '#8e8e93', fontFamily: sf }}>Selecione uma aba</div>
                ) : activeFeatures.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '120px', fontSize: '12px', color: '#8e8e93', fontFamily: sf }}>Sem feições</div>
                ) : (
                    <table style={{ minWidth: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: sf }}>
                        <thead>
                            <tr style={{ background: 'rgba(0,0,0,0.03)' }}>
                                <th style={{ position: 'sticky', top: 0, background: 'rgba(248,248,248,0.95)', padding: '5px 10px', textAlign: 'left', fontWeight: 600, color: '#8e8e93', borderBottom: '1px solid rgba(0,0,0,0.06)', width: '32px', backdropFilter: 'blur(4px)' }}>#</th>
                                {cols.map(col => (
                                    <th key={col} style={{ position: 'sticky', top: 0, background: 'rgba(248,248,248,0.95)', padding: '5px 10px', textAlign: 'left', fontWeight: 600, color: '#8e8e93', borderBottom: '1px solid rgba(0,0,0,0.06)', whiteSpace: 'nowrap', backdropFilter: 'blur(4px)' }}>{col}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, i) => (
                                <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.015)' }}>
                                    <td style={{ padding: '4px 10px', color: '#8e8e93', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>{i + 1}</td>
                                    {cols.map(col => (
                                        <td key={col} style={{ padding: '4px 10px', color: '#1c1c1e', borderBottom: '1px solid rgba(0,0,0,0.04)', whiteSpace: 'nowrap', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {row[col] == null ? '' : String(row[col])}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
            {rows.length > 0 && (
                <div style={{ padding: '4px 12px', borderTop: '1px solid rgba(0,0,0,0.06)', fontSize: '10px', color: '#8e8e93', fontFamily: sf, flexShrink: 0 }}>
                    {rows.length} feições
                </div>
            )}
        </div>
    );
};

// ── Main panel ────────────────────────────────────────────────────────────────
const MapPanel = ({ layers, layerVisibility, legendVisible, downloadVisible, attrVisible }: MapPanelProps) => {
    const activePanels: Tab[] = [
        ...(legendVisible ? ['legend' as Tab] : []),
        ...(downloadVisible ? ['download' as Tab] : []),
        ...(attrVisible ? ['attr' as Tab] : []),
    ];
    const [activeTab, setActiveTab] = useState<Tab>('legend');

    // Sync activeTab when panels change
    useEffect(() => {
        if (activePanels.length > 0 && !activePanels.includes(activeTab)) {
            setActiveTab(activePanels[0]);
        }
    }, [legendVisible, downloadVisible, attrVisible]); // eslint-disable-line react-hooks/exhaustive-deps

    if (activePanels.length === 0) return null;

    const effectiveTab: Tab = activePanels.length === 1 ? activePanels[0] : activeTab;
    const visibleLayers = layers.filter(l => layerVisibility[l.id] !== false);
    const downloadableLayers = layers.filter(l => l.file || l.url);
    const showTabs = activePanels.length > 1;
    const isAttr = effectiveTab === 'attr';

    const handleDownload = (layer: LayerConfig) => {
        const href = layer.file
            ? `${import.meta.env.BASE_URL}Produtos/${layer.file}`
            : (layer.url ?? '');
        if (!href) return;
        const link = document.createElement('a');
        link.href = href;
        link.download = layer.file || layer.label;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    if (legendVisible && !downloadVisible && !attrVisible && visibleLayers.length === 0) return null;

    const tabLabels: Record<Tab, string> = { legend: 'Legenda', download: 'Download', attr: 'Atributos' };

    return (
        <div style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 1000,
            background: isAttr ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.97)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            border: '1px solid rgba(0,0,0,0.08)',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
            minWidth: isAttr ? '0' : '160px',
            pointerEvents: (downloadVisible || attrVisible) ? 'auto' : 'none',
        }}>
            {/* Tabs */}
            {showTabs && (
                <div style={{ display: 'flex', borderBottom: '1px solid rgba(0,0,0,0.08)', pointerEvents: 'auto' }}>
                    {activePanels.map(tab => (
                        <button
                            key={tab}
                            onClick={() => setActiveTab(tab)}
                            style={{
                                flex: 1,
                                padding: '8px 12px',
                                fontSize: '11px',
                                fontWeight: effectiveTab === tab ? 600 : 400,
                                color: effectiveTab === tab ? '#1c1c1e' : '#8e8e93',
                                background: 'none',
                                border: 'none',
                                borderBottom: effectiveTab === tab ? '2px solid #3b82f6' : '2px solid transparent',
                                cursor: 'pointer',
                                fontFamily: sf,
                                transition: 'color 0.15s',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {tabLabels[tab]}
                        </button>
                    ))}
                </div>
            )}

            {/* Attr tab — no extra padding wrapper */}
            {effectiveTab === 'attr' && <AttrContent layers={layers} />}

            {/* Legend / Download tabs — padded wrapper */}
            {effectiveTab !== 'attr' && (
                <div style={{ padding: '10px 0' }}>
                    <div style={{
                        fontSize: '10px', fontWeight: 600, letterSpacing: '0.08em',
                        color: '#8e8e93', textTransform: 'uppercase', marginBottom: '8px',
                        fontFamily: sf, padding: '0 14px',
                    }}>
                        {tabLabels[effectiveTab]}
                    </div>

                    {effectiveTab === 'legend' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 14px' }}>
                            {visibleLayers.map(layer => (
                                <div key={layer.id} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {/* Fixed-size symbol container so text always aligns */}
                                    <div style={{ width: '18px', height: '14px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        {layer.geometryType === 'line' ? (
                                            <div style={{ width: '18px', height: '3px', borderRadius: '2px', background: layer.color }} />
                                        ) : (
                                            <div style={{ width: '13px', height: '13px', borderRadius: '3px', background: layer.color + '55', border: `1.5px solid ${layer.color}` }} />
                                        )}
                                    </div>
                                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: sf }}>
                                        {layer.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {effectiveTab === 'download' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
                            {downloadableLayers.map(layer => (
                                <button
                                    key={layer.id}
                                    onClick={() => handleDownload(layer)}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: '8px',
                                        width: '100%', padding: '7px 14px',
                                        background: 'none', border: 'none',
                                        cursor: 'pointer', textAlign: 'left',
                                        borderRadius: '0',
                                    }}
                                    onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.04)')}
                                    onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                                >
                                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: layer.color, flexShrink: 0 }} />
                                    <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', flex: 1, fontFamily: sf }}>
                                        {layer.label}
                                    </span>
                                    <span style={{ fontSize: '11px', color: '#8e8e93' }}>↓</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default MapPanel;

