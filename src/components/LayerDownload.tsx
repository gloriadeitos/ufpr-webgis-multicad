import { useState, useRef, useEffect } from 'react';
import { FontAwesomeIcon, faDownload } from '../utils/Icons';
import type { LayerDockItem } from './Footer';

interface LayerDownloadProps {
    layers: LayerDockItem[];
}

const LayerDownload = ({ layers }: LayerDownloadProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleDownload = (layer: LayerDockItem) => {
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

    const downloadableLayers = layers.filter(l => l.file || l.url);

    return (
        <div className="relative" ref={menuRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-150 ${isOpen
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-600'
                    }`}
                title="Baixar camadas"
            >
                <FontAwesomeIcon icon={faDownload} className="text-sm" />
            </button>

            {isOpen && (
                <div className="absolute top-full right-0 mt-2 bg-white/95 backdrop-blur-xl border border-gray-200 rounded-lg shadow-lg z-40 min-w-max overflow-hidden">
                    {downloadableLayers.map(layer => (
                        <button
                            key={layer.id}
                            onClick={() => handleDownload(layer)}
                            className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-b-0"
                        >
                            <div
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: layer.color }}
                            />
                            <span className="text-sm text-gray-700">{layer.label}</span>
                            <FontAwesomeIcon icon={faDownload} className="text-[10px] text-gray-400 ml-auto" />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default LayerDownload;
