// MapLayerGallery.tsx
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FontAwesomeIcon, faMap } from '../utils/Icons';

interface MapLayerGalleryProps {
    baseLayer: string;
    onBaseLayerChange: (layer: string) => void;
    isOpen: boolean;
    onToggle: () => void;
}

const MapLayerGallery = ({ baseLayer, onBaseLayerChange, isOpen, onToggle }: MapLayerGalleryProps) => {
    const [dropTop, setDropTop] = useState(0);
    // Rastreia qual instância abriu o portal (desktop vs mobile compartilham isOpen)
    const [isActiveSource, setIsActiveSource] = useState(false);
    const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
    // Padrão React de estado derivado: reseta isActiveSource quando isOpen fecha
    if (prevIsOpen !== isOpen) {
        setPrevIsOpen(isOpen);
        if (!isOpen) setIsActiveSource(false);
    }

    const handleToggle = () => {
        if (!isOpen) {
            setIsActiveSource(true);
            setDropTop((() => {
                const header = document.querySelector('header');
                return header ? header.getBoundingClientRect().bottom + 10 : 0;
            })());
        }
        onToggle();
    };

    const maps = [
        { id: 'osm', name: 'OpenStreetMap', description: 'Detalhado', thumbnail: 'https://tile.openstreetmap.org/2/2/1.png' },
        { id: 'satellite', name: 'Satelite (Esri)', description: 'Imagem aerea', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/2/1' },
        { id: 'topo', name: 'Topografico', description: 'Com relevo', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/2/2/1' },
        { id: 'streets', name: 'Ruas (Esri)', description: 'Ruas e limites', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/2/2/1' },
        { id: 'dark', name: 'Dark Map', description: 'Tema escuro', thumbnail: 'https://basemaps.cartocdn.com/dark_all/2/2/1.png' },
        { id: 'light', name: 'Light Map', description: 'Tema claro', thumbnail: 'https://basemaps.cartocdn.com/light_all/2/2/1.png' },
    ];

    return (
        <div className="relative">
            <button
                onClick={handleToggle}
                className={`flex items-center justify-center w-11 h-11 sm:w-9 sm:h-9 rounded-xl transition-all duration-150 ${isOpen
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-600'
                    }`}
                title="Galeria de Mapas"
            >
                <FontAwesomeIcon icon={faMap} className="text-sm" />
            </button>

            {isOpen && isActiveSource && createPortal(
                <div
                    style={{
                        position: 'fixed',
                        top: dropTop,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 9999,
                        borderRadius: '12px',
                        background: 'rgba(255,255,255,0.82)',
                        backdropFilter: 'blur(20px) saturate(180%)',
                        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
                        border: '1px solid rgba(0,0,0,0.08)',
                        boxShadow: '0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08)',
                        maxWidth: 'calc(100vw - 16px)',
                    }}
                >
                    <div className="flex gap-2.5 px-3.5 py-3.5 overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
                        {maps.map(map => {
                            const isSelected = baseLayer === map.id;
                            return (
                                <div
                                    key={map.id}
                                    className={`shrink-0 relative transition-all duration-200 rounded-lg cursor-pointer ${isSelected ? 'scale-[1.04]' : 'hover:scale-[1.02]'
                                        }`}
                                    onClick={() => onBaseLayerChange(map.id)}
                                >
                                    <div className={`relative rounded-lg overflow-hidden w-28 h-20 ${isSelected
                                        ? 'ring-[3px] ring-blue-500 shadow-lg'
                                        : 'ring-1 ring-gray-200 hover:ring-gray-300'
                                        }`}>
                                        <img
                                            src={map.thumbnail}
                                            alt={map.name}
                                            className="w-full h-full object-cover"
                                            onError={e => {
                                                (e.target as HTMLImageElement).src =
                                                    'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23e5e7eb%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E';
                                            }}
                                        />
                                        <div className={`absolute bottom-0 left-0 right-0 px-1.5 py-1 ${isSelected ? 'bg-blue-500/90' : 'bg-linear-to-t from-black/70 to-transparent'
                                            }`}>
                                            <p className="text-[10px] font-medium text-white text-center truncate">{map.name}</p>
                                            <p className="text-[8px] text-gray-200 text-center truncate">{map.description}</p>
                                        </div>
                                    </div>
                                    {isSelected && (
                                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-blue-500 rounded-full flex items-center justify-center shadow-md z-10">
                                            <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                            </svg>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

export default MapLayerGallery;
