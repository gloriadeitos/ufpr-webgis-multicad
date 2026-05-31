// MapLayerGallery.tsx
import { useRef, useEffect } from 'react';
import { FontAwesomeIcon, faMap } from '../utils/Icons';

interface MapLayerGalleryProps {
    baseLayer: string;
    onBaseLayerChange: (layer: string) => void;
    isOpen: boolean;
    onToggle: () => void;
}

const MapLayerGallery = ({ baseLayer, onBaseLayerChange, isOpen, onToggle }: MapLayerGalleryProps) => {
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                if (isOpen) onToggle();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen, onToggle]);

    const maps = [
        { id: 'osm', name: 'OpenStreetMap', description: 'Detalhado', thumbnail: 'https://tile.openstreetmap.org/2/2/1.png' },
        { id: 'satellite', name: 'Satelite (Esri)', description: 'Imagem aerea', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/2/1' },
        { id: 'topo', name: 'Topografico', description: 'Com relevo', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/2/2/1' },
        { id: 'streets', name: 'Ruas (Esri)', description: 'Ruas e limites', thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/2/2/1' },
        { id: 'dark', name: 'Dark Map', description: 'Tema escuro', thumbnail: 'https://basemaps.cartocdn.com/dark_all/2/2/1.png' },
        { id: 'light', name: 'Light Map', description: 'Tema claro', thumbnail: 'https://basemaps.cartocdn.com/light_all/2/2/1.png' },
    ];

    return (
        <div className="relative" ref={menuRef}>
            <button
                onClick={onToggle}
                className={`flex items-center justify-center w-10 h-10 rounded-lg transition-all duration-200 ${isOpen
                        ? 'bg-blue-100 text-blue-700 border border-blue-300'
                        : 'bg-gray-100/80 hover:bg-gray-200/80 text-gray-700 border border-gray-200/50'
                    }`}
                title="Galeria de Mapas"
            >
                <FontAwesomeIcon icon={faMap} className="text-lg" />
            </button>

            {isOpen && (
                <div className="fixed top-20 left-1/2 -translate-x-1/2 bg-white border border-gray-200 rounded-2xl shadow-xl z-40">
                    <div className="flex gap-3 px-4 py-4">
                        {maps.map(map => {
                            const isSelected = baseLayer === map.id;
                            return (
                                <div
                                    key={map.id}
                                    className={`shrink-0 relative transition-all duration-200 rounded-xl cursor-pointer ${isSelected ? 'scale-[1.04]' : 'hover:scale-[1.02]'
                                        }`}
                                    onClick={() => onBaseLayerChange(map.id)}
                                >
                                    <div className={`relative rounded-xl overflow-hidden w-32 h-24 ${isSelected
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
                                        <div className={`absolute bottom-0 left-0 right-0 px-2 py-1.5 ${isSelected ? 'bg-blue-500/90' : 'bg-gradient-to-t from-black/70 to-transparent'
                                            }`}>
                                            <p className="text-[11px] font-medium text-white text-center truncate">{map.name}</p>
                                            <p className="text-[9px] text-gray-200 text-center truncate">{map.description}</p>
                                        </div>
                                    </div>
                                    {isSelected && (
                                        <div className="absolute -top-2 -right-2 w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center shadow-md z-10">
                                            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                            </svg>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

export default MapLayerGallery;
