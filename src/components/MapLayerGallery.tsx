// MapLayerGallery.tsx
import { useState, useRef, useEffect } from 'react';
import { FontAwesomeIcon, faMap, faChevronLeft, faChevronRight } from '../utils/Icons';

interface MapLayerGalleryProps {
    baseLayer: string;
    onBaseLayerChange: (layer: string) => void;
    isOpen: boolean;
    onToggle: () => void;
}

const MapLayerGallery = ({ baseLayer, onBaseLayerChange, isOpen, onToggle }: MapLayerGalleryProps) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [scrollPosition, setScrollPosition] = useState(0);
    const [maxScroll, setMaxScroll] = useState(0);

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;

        const updateMaxScroll = () => {
            setMaxScroll(Math.max(0, container.scrollWidth - container.clientWidth));
        };

        updateMaxScroll();

        const handleScroll = () => {
            setScrollPosition(container.scrollLeft);
        };

        container.addEventListener('scroll', handleScroll);
        window.addEventListener('resize', updateMaxScroll);

        return () => {
            container.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', updateMaxScroll);
        };
    }, [isOpen]);

    const maps = [
        {
            id: 'osm',
            name: 'OpenStreetMap',
            thumbnail: 'https://tile.openstreetmap.org/2/2/1.png',
            description: 'Detalhado'
        },
        {
            id: 'satellite',
            name: 'Satélite (Esri)',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/2/1',
            description: 'Imagem aérea'
        },
        {
            id: 'topo',
            name: 'Topográfico',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/2/2/1',
            description: 'Com relevo'
        },
        {
            id: 'streets',
            name: 'Ruas (Esri)',
            thumbnail: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/2/2/1',
            description: 'Ruas e limites'
        },
        {
            id: 'dark',
            name: 'Dark Map',
            thumbnail: 'https://basemaps.cartocdn.com/dark_all/2/2/1.png',
            description: 'Tema escuro'
        },
        {
            id: 'light',
            name: 'Light Map',
            thumbnail: 'https://basemaps.cartocdn.com/light_all/2/2/1.png',
            description: 'Tema claro'
        }
    ];

    const handleSelect = (layerId: string) => {
        onBaseLayerChange(layerId);
    };

    const scroll = (direction: 'left' | 'right') => {
        if (scrollContainerRef.current) {
            const scrollAmount = 300;
            scrollContainerRef.current.scrollBy({
                left: direction === 'left' ? -scrollAmount : scrollAmount,
                behavior: 'smooth',
            });
        }
    };

    return (
        <>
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
                <div className="absolute top-full left-0 right-0 border-b border-gray-200/50 bg-white/95 backdrop-blur-xl z-10 shadow-xl">
                    <div className="px-4 sm:px-6 py-0">
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => scroll('left')}
                                className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-white/80 hover:bg-gray-100 transition-all duration-200 shadow-sm border border-gray-200/50"
                                title="Scroll esquerda"
                            >
                                <FontAwesomeIcon icon={faChevronLeft} className="text-gray-700 text-sm" />
                            </button>

                            <div
                                ref={scrollContainerRef}
                                className="flex-1 overflow-x-auto overflow-y-visible scroll-smooth"
                                style={{ scrollBehavior: 'smooth' }}
                            >
                                <div className="flex justify-center">
                                    <div className="flex gap-3">
                                        {maps.map((map) => {
                                            const isSelected = baseLayer === map.id;
                                            return (
                                                <div
                                                    key={map.id}
                                                    className={`shrink-0 relative transition-all duration-200 rounded-xl mt-2.5 mb-1.5
                                                        ${isSelected ? 'scale-[1.02]' : 'hover:scale-[1.01]'
                                                        }`}
                                                >
                                                    <button
                                                        onClick={() => handleSelect(map.id)}
                                                        className={`relative rounded-xl w-32 h-24
                                                            ${isSelected
                                                                ? 'ring-4 ring-blue-500 shadow-lg'
                                                                : 'ring-1 ring-gray-200/80 hover:ring-gray-300'
                                                            }`}
                                                    >
                                                        <div className="w-full h-full rounded-xl overflow-hidden">
                                                            <img
                                                                src={map.thumbnail}
                                                                alt={map.name}
                                                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                                onError={(e) => {
                                                                    (e.target as HTMLImageElement).src = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect fill=%22%23e5e7eb%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E';
                                                                }}
                                                            />
                                                        </div>

                                                        <div className={`absolute bottom-0 left-0 right-0 px-1.5 py-1 rounded-b-xl transition-all duration-200
                                                            ${isSelected
                                                                ? 'bg-blue-500/90'
                                                                : 'bg-gradient-to-t from-black/70 to-transparent group-hover:from-black/80'
                                                            }`}>
                                                            <p className={`text-[11px] font-medium truncate ${isSelected ? 'text-white' : 'text-white'}`}>
                                                                {map.name}
                                                            </p>
                                                            <p className={`text-[9px] truncate ${isSelected ? 'text-blue-100' : 'text-gray-200'}`}>
                                                                {map.description}
                                                            </p>
                                                        </div>
                                                    </button>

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
                            </div>

                            <button
                                onClick={() => scroll('right')}
                                className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-white/80 hover:bg-gray-100 transition-all duration-200 shadow-sm border border-gray-200/50"
                                title="Scroll direita"
                            >
                                <FontAwesomeIcon icon={faChevronRight} className="text-gray-700 text-sm" />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default MapLayerGallery;