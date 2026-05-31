import type { LayerConfig } from './Map';

interface MapLegendProps {
    layers: LayerConfig[];
    layerVisibility: Record<string, boolean>;
}

const MapLegend = ({ layers, layerVisibility }: MapLegendProps) => {
    const visible = layers.filter(l => layerVisibility[l.id] !== false);
    if (visible.length === 0) return null;

    const card: React.CSSProperties = {
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: 1000,
        background: 'rgba(255,255,255,0.82)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        border: '1px solid rgba(0,0,0,0.08)',
        borderRadius: '14px',
        padding: '10px 14px',
        boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
        pointerEvents: 'none',
        minWidth: '140px',
    };

    const title: React.CSSProperties = {
        fontSize: '10px',
        fontWeight: 600,
        letterSpacing: '0.08em',
        color: '#8e8e93',
        textTransform: 'uppercase',
        marginBottom: '8px',
        fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif",
    };

    const label: React.CSSProperties = {
        fontSize: '12px',
        fontWeight: 500,
        color: '#1c1c1e',
        fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif",
    };

    return (
        <div style={card}>
            <div style={title}>Legenda</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {visible.map(layer => (
                    <div key={layer.id} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {layer.geometryType === 'line' ? (
                            <div style={{
                                width: '18px',
                                height: '3px',
                                borderRadius: '2px',
                                background: layer.color,
                                flexShrink: 0,
                            }} />
                        ) : (
                            <div style={{
                                width: '12px',
                                height: '12px',
                                borderRadius: '3px',
                                background: layer.color + '55',
                                border: `2px solid ${layer.color}`,
                                flexShrink: 0,
                            }} />
                        )}
                        <span style={label}>{layer.label}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default MapLegend;
