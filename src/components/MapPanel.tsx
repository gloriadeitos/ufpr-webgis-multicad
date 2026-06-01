import { useState } from 'react';
import type { LayerConfig } from './Map';

interface MapPanelProps {
    layers: LayerConfig[];
    layerVisibility: Record<string, boolean>;
    legendVisible: boolean;
    downloadVisible: boolean;
}

type Tab = 'legend' | 'download';

const sf = "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif";

const MapPanel = ({ layers, layerVisibility, legendVisible, downloadVisible }: MapPanelProps) => {
    const [activeTab, setActiveTab] = useState<Tab>('legend');

    const showTabs = legendVisible && downloadVisible;
    const effectiveTab: Tab = showTabs ? activeTab : legendVisible ? 'legend' : 'download';
    const visibleLayers = layers.filter(l => layerVisibility[l.id] !== false);
    const downloadableLayers = layers.filter(l => l.file || l.url);

    if (!legendVisible && !downloadVisible) return null;
    if (legendVisible && !downloadVisible && visibleLayers.length === 0) return null;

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

    return (
        <div style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 1000,
            background: 'rgba(255,255,255,0.82)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            border: '1px solid rgba(0,0,0,0.08)',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
            minWidth: '160px',
            pointerEvents: downloadVisible ? 'auto' : 'none',
        }}>
            {/* Abas — só aparecem quando os dois painéis estão ativos */}
            {showTabs && (
                <div style={{ display: 'flex', borderBottom: '1px solid rgba(0,0,0,0.08)', pointerEvents: 'auto' }}>
                    {(['legend', 'download'] as Tab[]).map(tab => (
                        <button
                            key={tab}
                            onClick={() => setActiveTab(tab)}
                            style={{
                                flex: 1,
                                padding: '8px 0',
                                fontSize: '11px',
                                fontWeight: effectiveTab === tab ? 600 : 400,
                                color: effectiveTab === tab ? '#1c1c1e' : '#8e8e93',
                                background: 'none',
                                border: 'none',
                                borderBottom: effectiveTab === tab ? '2px solid #3b82f6' : '2px solid transparent',
                                cursor: 'pointer',
                                fontFamily: sf,
                                transition: 'color 0.15s',
                            }}
                        >
                            {tab === 'legend' ? 'Legenda' : 'Download'}
                        </button>
                    ))}
                </div>
            )}

            <div style={{ padding: '10px 14px' }}>
                {/* Título — só quando não há abas */}
                {!showTabs && (
                    <div style={{
                        fontSize: '10px', fontWeight: 600, letterSpacing: '0.08em',
                        color: '#8e8e93', textTransform: 'uppercase', marginBottom: '8px',
                        fontFamily: sf,
                    }}>
                        {effectiveTab === 'legend' ? 'Legenda' : 'Download'}
                    </div>
                )}

                {/* Conteúdo Legenda */}
                {effectiveTab === 'legend' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {visibleLayers.map(layer => (
                            <div key={layer.id} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {layer.geometryType === 'line' ? (
                                    <div style={{ width: '18px', height: '3px', borderRadius: '2px', background: layer.color, flexShrink: 0 }} />
                                ) : (
                                    <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: layer.color + '55', border: `2px solid ${layer.color}`, flexShrink: 0 }} />
                                )}
                                <span style={{ fontSize: '12px', fontWeight: 500, color: '#1c1c1e', fontFamily: sf }}>
                                    {layer.label}
                                </span>
                            </div>
                        ))}
                    </div>
                )}

                {/* Conteúdo Download */}
                {effectiveTab === 'download' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {downloadableLayers.map(layer => (
                            <button
                                key={layer.id}
                                onClick={() => handleDownload(layer)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '8px',
                                    width: '100%', padding: '4px 2px',
                                    background: 'none', border: 'none',
                                    cursor: 'pointer', textAlign: 'left',
                                    borderRadius: '6px',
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
        </div>
    );
};

export default MapPanel;
