import { useState, useRef, useEffect, useMemo } from 'react';
import { FontAwesomeIcon, faXmark, faDownload, faFilter, faTableColumns, faMagnifyingGlass } from '../utils/Icons';
import type { LayerDockItem } from './Footer';

interface AttributeTableProps {
    layers: LayerDockItem[];
    height: number;
    onHeightChange: (h: number) => void;
    onClose: () => void;
    onResizeStart?: () => void;
    onResizeEnd?: () => void;
}

const MIN_HEIGHT = 120;
const MAX_HEIGHT = 600;

function evalQuery(row: Record<string, any>, query: string): boolean {
    const q = query.trim();
    if (!q) return true;
    const match = q.match(/^(.+?)\s*(>=|<=|!=|contains|>|<|=)\s*(.*)$/i);
    if (!match) return true;
    const field = match[1].trim();
    const op = match[2].toLowerCase();
    const rawVal = match[3].trim().replace(/^["']|["']$/g, '');
    const cellRaw = row[field];
    if (cellRaw == null) return op === '!=';
    const cell = String(cellRaw);
    const num = parseFloat(rawVal);
    const cellNum = parseFloat(cell);
    switch (op) {
        case '=': return cell.toLowerCase() === rawVal.toLowerCase();
        case '!=': return cell.toLowerCase() !== rawVal.toLowerCase();
        case '>': return !isNaN(num) && !isNaN(cellNum) && cellNum > num;
        case '<': return !isNaN(num) && !isNaN(cellNum) && cellNum < num;
        case '>=': return !isNaN(num) && !isNaN(cellNum) && cellNum >= num;
        case '<=': return !isNaN(num) && !isNaN(cellNum) && cellNum <= num;
        case 'contains': return cell.toLowerCase().includes(rawVal.toLowerCase());
        default: return true;
    }
}

const AttributeTable = ({ layers, height, onHeightChange, onClose, onResizeStart, onResizeEnd }: AttributeTableProps) => {
    const geojsonLayers = layers.filter(l => l.file && (l.type === 'geojson' || !l.type));
    const [activeTab, setActiveTab] = useState(geojsonLayers[0]?.id ?? '');
    const [features, setFeatures] = useState<Record<string, any[]>>({});
    const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());
    const loadedRef = useRef<Set<string>>(new Set());

    // Column visibility per layer
    const [hiddenCols, setHiddenCols] = useState<Record<string, Set<string>>>({});

    // Selection mode: null = normal, 'csv'/'geojson' = selecting for download
    const [selectionMode, setSelectionMode] = useState<'csv' | 'geojson' | null>(null);
    const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());

    // Simple text search
    const [searchInput, setSearchInput] = useState('');
    const [searchText, setSearchText] = useState('');

    // Monografia PDF lightbox
    const [pdfLightbox, setPdfLightbox] = useState<{ url: string; name: string } | null>(null);

    // Layers that have monografia PDFs keyed by AP number
    const MONO_LAYER_IDS = new Set(['pontos_controle', 'pontos_apoio']);
    const hasMonoCol = MONO_LAYER_IDS.has(activeTab);
    const getMonoUrl = (name: string | undefined) => {
        const m = name?.match(/^AP(\d+)$/i);
        return m ? `${import.meta.env.BASE_URL}Produtos/Monografias/MonografiaA${String(parseInt(m[1], 10)).padStart(2, '0')}.pdf` : null;
    };

    // WHERE clause filter
    const [queryText, setQueryText] = useState('');
    const [queryInput, setQueryInput] = useState('');
    const [showQueryBar, setShowQueryBar] = useState(false);
    const [showColPicker, setShowColPicker] = useState(false);
    const colPickerRef = useRef<HTMLDivElement>(null);

    // Resize
    const dragging = useRef(false);
    const startY = useRef(0);
    const startH = useRef(0);

    // Reset all state on tab change
    useEffect(() => {
        setSelectionMode(null);
        setSelectedRows(new Set());
        setSearchText('');
        setSearchInput('');
        setQueryText('');
        setQueryInput('');
        setShowQueryBar(false);
        setShowColPicker(false);
    }, [activeTab]);

    // Close col picker on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (colPickerRef.current && !colPickerRef.current.contains(e.target as Node)) {
                setShowColPicker(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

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

    useEffect(() => {
        const onMove = (e: MouseEvent) => {
            if (!dragging.current) return;
            const delta = startY.current - e.clientY;
            const newH = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startH.current + delta));
            onHeightChange(newH);
        };
        const onUp = () => {
            if (dragging.current) onResizeEnd?.();
            dragging.current = false;
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [onHeightChange, onResizeEnd]);

    const handleResizeMouseDown = (e: React.MouseEvent) => {
        dragging.current = true;
        startY.current = e.clientY;
        startH.current = height;
        onResizeStart?.();
        e.preventDefault();
    };

    // Derived
    const activeFeatures = features[activeTab];
    const allRows = useMemo(() => activeFeatures?.map(f => f.properties ?? {}) ?? [], [activeFeatures]);
    const allCols = useMemo(() => allRows.length ? Object.keys(allRows[0]) : [], [allRows]);
    const tabHiddenCols = hiddenCols[activeTab] ?? new Set<string>();
    const visibleCols = useMemo(() => allCols.filter(c => !tabHiddenCols.has(c)), [allCols, tabHiddenCols]);

    // Apply both text search (all cols) and WHERE clause
    const filteredRows = useMemo(() => {
        return allRows.map((row, origIdx) => ({ row, origIdx })).filter(({ row }) => {
            if (!evalQuery(row, queryText)) return false;
            if (searchText.trim()) {
                const lower = searchText.toLowerCase();
                return allCols.some(c => row[c] != null && String(row[c]).toLowerCase().includes(lower));
            }
            return true;
        });
    }, [allRows, queryText, searchText, allCols]);

    const isLoading = loadingIds.has(activeTab);
    const selCount = selectedRows.size;

    // Selection helpers
    const enterSelectionMode = (format: 'csv' | 'geojson') => {
        setSelectionMode(format);
        setSelectedRows(new Set());
    };
    const cancelSelection = () => { setSelectionMode(null); setSelectedRows(new Set()); };
    const toggleRow = (origIdx: number) => {
        if (selectionMode === null) return;
        setSelectedRows(prev => { const s = new Set(prev); s.has(origIdx) ? s.delete(origIdx) : s.add(origIdx); return s; });
    };

    const toggleCol = (col: string) => {
        setHiddenCols(prev => {
            const s = new Set(prev[activeTab] ?? []);
            s.has(col) ? s.delete(col) : s.add(col);
            return { ...prev, [activeTab]: s };
        });
    };

    const applyQuery = () => { setQueryText(queryInput); };
    const clearQuery = () => { setQueryText(''); setQueryInput(''); };

    const getDownloadIndices = () => {
        const filtered = filteredRows.map(({ origIdx }) => origIdx);
        if (selCount === 0) return filtered;
        return filtered.filter(i => selectedRows.has(i));
    };

    const doDownload = (format: 'csv' | 'geojson') => {
        const indices = getDownloadIndices();
        if (format === 'csv') {
            const escape = (v: string) => v.includes(',') || v.includes('"') || v.includes('\n') ? `"${v.replace(/"/g, '""')}"` : v;
            const cellStr = (c: string, i: number) => {
                const v = allRows[i][c];
                if (v == null) return '';
                if (Array.isArray(v)) return v.join(';');
                return String(v);
            };
            const header = visibleCols.map(escape).join(',');
            const rows = indices.map(i =>
                visibleCols.map(c => escape(cellStr(c, i))).join(',')
            );
            const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `${activeTab}.csv`; a.click();
            URL.revokeObjectURL(url);
        } else {
            if (!activeFeatures) return;
            const fc = { type: 'FeatureCollection', features: indices.map(i => activeFeatures[i]) };
            const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `${activeTab}.geojson`; a.click();
            URL.revokeObjectURL(url);
        }
    };

    const confirmDownload = () => {
        if (selectionMode) doDownload(selectionMode);
        cancelSelection();
    };

    return (
        <div style={{ height, flexShrink: 0 }} className="w-full bg-white border-t border-gray-200 flex flex-col select-none overflow-hidden">

            {/* Handle de resize */}
            <div className="w-full h-2 cursor-ns-resize bg-gray-100 hover:bg-blue-100 transition-colors flex items-center justify-center shrink-0 group" onMouseDown={handleResizeMouseDown}>
                <div className="w-12 h-1 rounded-full bg-gray-300 group-hover:bg-blue-400 transition-colors" />
            </div>

            {/* Abas */}
            <div className="flex items-center border-b border-gray-200 shrink-0 overflow-x-auto bg-white">
                {geojsonLayers.map(layer => (
                    <button key={layer.id} onClick={() => setActiveTab(layer.id)}
                        className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${activeTab === layer.id ? 'border-blue-500 text-blue-600 bg-blue-50' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: layer.color }} />
                        {layer.label}
                    </button>
                ))}
                <div className="ml-auto pr-2 shrink-0">
                    <button onClick={onClose} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors" title="Fechar tabela">
                        <FontAwesomeIcon icon={faXmark} className="text-xs" />
                    </button>
                </div>
            </div>

            {/* Toolbar */}
            {activeFeatures && activeFeatures.length > 0 && (
                selectionMode !== null ? (
                    /* ── Selection mode ── */
                    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-blue-100 bg-blue-50/70 shrink-0">
                        <span className="text-xs text-blue-600">
                            Clique nas linhas para selecionar
                            {selCount > 0 && <span className="font-semibold"> · {selCount} selecionada{selCount !== 1 ? 's' : ''}</span>}
                        </span>
                        <div className="ml-auto flex items-center gap-1.5">
                            <button onClick={confirmDownload}
                                className="flex items-center gap-1 px-3 py-1 text-xs rounded bg-blue-500 text-white hover:bg-blue-600 transition-colors font-medium whitespace-nowrap">
                                <FontAwesomeIcon icon={faDownload} className="text-[10px]" />
                                {selCount > 0
                                    ? `Baixar ${selCount} (${selectionMode.toUpperCase()})`
                                    : `Baixar tudo (${selectionMode.toUpperCase()})`}
                            </button>
                            <button onClick={cancelSelection}
                                className="px-2 py-1 text-xs rounded bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors">
                                Cancelar
                            </button>
                        </div>
                    </div>
                ) : (
                    /* ── Normal toolbar ── */
                    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-100 bg-gray-50/80 shrink-0">
                        {/* Simple text search */}
                        <div className="relative flex-1 max-w-xs min-w-0">
                            <FontAwesomeIcon icon={faMagnifyingGlass} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-[10px] pointer-events-none" />
                            <input
                                type="text"
                                value={searchInput}
                                onChange={e => {
                                    setSearchInput(e.target.value);
                                    if (!e.target.value) setSearchText('');
                                }}
                                onKeyDown={e => e.key === 'Enter' && setSearchText(searchInput)}
                                placeholder="Pesquisar em todos os atributos..."
                                className="w-full text-xs pl-6 pr-6 py-1 border border-gray-200 rounded outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 placeholder-gray-300 bg-white"
                            />
                            {searchInput && (
                                <button
                                    onClick={() => { setSearchInput(''); setSearchText(''); }}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500 text-[10px] leading-none"
                                >✕</button>
                            )}
                        </div>

                        <span className="text-xs text-gray-400 whitespace-nowrap shrink-0">
                            {filteredRows.length} {filteredRows.length !== 1 ? 'feições' : 'feição'}{(queryText || searchText) ? ' (filtrado)' : ''}
                        </span>

                        {/* Botões todos à direita */}
                        <div className="ml-auto flex items-center gap-1.5 shrink-0">

                            {/* Download buttons → enter selection mode */}
                            <button onClick={() => enterSelectionMode('csv')}
                                className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 transition-colors">
                                <FontAwesomeIcon icon={faDownload} className="text-[10px]" /> CSV
                            </button>
                            <button onClick={() => enterSelectionMode('geojson')}
                                className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 transition-colors">
                                <FontAwesomeIcon icon={faDownload} className="text-[10px]" /> GeoJSON
                            </button>

                            {/* WHERE filter + col picker */}
                            <button onClick={() => { setShowQueryBar(v => !v); setShowColPicker(false); }}
                                className={`flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors ${showQueryBar || queryText ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-gray-200 hover:bg-gray-50 text-gray-600'}`}
                                title="Filtro avançado (WHERE)">
                                <FontAwesomeIcon icon={faFilter} className="text-[10px]" /> Filtrar
                            </button>

                            <div className="relative" ref={colPickerRef}>
                                <button onClick={() => { setShowColPicker(v => !v); setShowQueryBar(false); }}
                                    className={`flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors ${showColPicker ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-gray-200 hover:bg-gray-50 text-gray-600'}`}
                                    title="Escolher colunas">
                                    <FontAwesomeIcon icon={faTableColumns} className="text-[10px]" /> Colunas
                                </button>
                                {showColPicker && (
                                    <div className="absolute right-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg min-w-42.5 max-h-64 overflow-y-auto py-1">
                                        <div className="px-3 py-1 mb-1 border-b border-gray-100 flex items-center justify-between">
                                            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">Colunas visíveis</span>
                                            <button onClick={() => setHiddenCols(prev => ({ ...prev, [activeTab]: new Set() }))}
                                                className="text-[10px] text-blue-500 hover:text-blue-700">Mostrar todas</button>
                                        </div>
                                        {allCols.map(col => (
                                            <label key={col} className="flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 cursor-pointer">
                                                <input type="checkbox" checked={!tabHiddenCols.has(col)} onChange={() => toggleCol(col)} className="accent-blue-500" />
                                                <span className="text-xs text-gray-700 truncate">{col}</span>
                                            </label>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )
            )}

            {/* WHERE query bar */}
            {showQueryBar && selectionMode === null && (
                <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-100 bg-white shrink-0">
                    <span className="text-xs font-mono text-gray-400 whitespace-nowrap">WHERE</span>
                    <input type="text" value={queryInput} onChange={e => setQueryInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && applyQuery()}
                        placeholder={`campo = "valor"  •  campo > 100  •  campo contains "texto"`}
                        className="flex-1 text-xs px-2 py-1 border border-gray-200 rounded outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 placeholder-gray-300 font-mono"
                        autoFocus />
                    <button onClick={applyQuery} className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors whitespace-nowrap">Aplicar</button>
                    {queryText && (
                        <button onClick={clearQuery} className="px-2 py-1 text-xs bg-gray-100 text-gray-600 rounded hover:bg-gray-200 transition-colors whitespace-nowrap">Limpar</button>
                    )}
                </div>
            )}

            {/* Tabela */}
            <div className="flex-1 overflow-auto">
                {isLoading ? (
                    <div className="flex items-center justify-center h-full text-sm text-gray-400">Carregando...</div>
                ) : !activeFeatures ? (
                    <div className="flex items-center justify-center h-full text-sm text-gray-400">Selecione uma aba para carregar os dados</div>
                ) : activeFeatures.length === 0 ? (
                    <div className="flex items-center justify-center h-full text-sm text-gray-400">Sem feições nesta camada</div>
                ) : filteredRows.length === 0 ? (
                    <div className="flex items-center justify-center h-full text-sm text-gray-400">Nenhuma feição corresponde ao filtro</div>
                ) : (
                    <table className="min-w-full text-xs border-collapse">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-gray-50">
                                <th className="px-3 py-1.5 text-left font-semibold text-gray-400 border-b border-gray-200 w-10">#</th>
                                {visibleCols.map(col => (
                                    <th key={col} className="px-3 py-1.5 text-left font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">{col}</th>
                                ))}
                                {hasMonoCol && (
                                    <th className="px-3 py-1.5 text-left font-semibold text-gray-500 border-b border-gray-200 whitespace-nowrap">Monografia</th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.map(({ row, origIdx }, displayIdx) => {
                                const isSelected = selectionMode !== null && selectedRows.has(origIdx);
                                return (
                                    <tr key={origIdx}
                                        onClick={() => toggleRow(origIdx)}
                                        className={`transition-colors ${selectionMode !== null ? 'cursor-pointer' : ''} ${isSelected
                                            ? 'bg-[#0071e3]'
                                            : displayIdx % 2 === 0
                                                ? `bg-white ${selectionMode !== null ? 'hover:bg-blue-50' : ''}`
                                                : `bg-gray-50/60 ${selectionMode !== null ? 'hover:bg-blue-50' : ''}`
                                            }`}>
                                        <td className={`px-3 py-1 border-b ${isSelected ? 'border-blue-400 text-blue-100' : 'border-gray-100 text-gray-400'}`}>
                                            {origIdx + 1}
                                        </td>
                                        {visibleCols.map(col => {
                                            const val = row[col];
                                            const isFachadas = col === 'fachadas' && Array.isArray(val) && val.length > 0;
                                            return (
                                                <td key={col}
                                                    className={`px-3 py-1 border-b ${isFachadas ? '' : 'whitespace-nowrap'} ${isSelected ? 'border-blue-400 text-white' : 'border-gray-100 text-gray-700'}`}
                                                    style={isFachadas ? {} : { maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                    {isFachadas ? (
                                                        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'nowrap' }}>
                                                            {(val as string[]).map((f, i) => (
                                                                <a key={i} href={`${import.meta.env.BASE_URL}Produtos/${f}`} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}>
                                                                    <img
                                                                        src={`${import.meta.env.BASE_URL}Produtos/${f}`}
                                                                        loading="lazy"
                                                                        style={{ height: 38, width: 'auto', borderRadius: 4, objectFit: 'cover', border: '1px solid rgba(0,0,0,0.10)', display: 'block', cursor: 'pointer' }}
                                                                        title={f.split('/').pop()}
                                                                    />
                                                                </a>
                                                            ))}
                                                        </div>
                                                    ) : val == null ? '' : String(val)}
                                                </td>
                                            );
                                        })}
                                        {hasMonoCol && (() => {
                                            const monoUrl = getMonoUrl(row['Name'] as string | undefined);
                                            return (
                                                <td className={`px-3 py-1 border-b whitespace-nowrap ${isSelected ? 'border-blue-400' : 'border-gray-100'}`} onClick={e => e.stopPropagation()}>
                                                    {monoUrl ? (
                                                        <div style={{ display: 'flex', gap: 4 }}>
                                                            <button
                                                                onClick={() => setPdfLightbox({ url: monoUrl, name: row['Name'] as string })}
                                                                style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '2px 7px', background: 'rgba(234,88,12,0.08)', border: '1px solid rgba(234,88,12,0.25)', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#EA580C', whiteSpace: 'nowrap' }}
                                                            >
                                                                <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2 2h5l3 3v5H2V2Z" stroke="#EA580C" strokeWidth="1.2" strokeLinejoin="round" /><path d="M7 2v3h3" stroke="#EA580C" strokeWidth="1.2" strokeLinejoin="round" /><path d="M4 7h4M4 9h2" stroke="#EA580C" strokeWidth="1.1" strokeLinecap="round" /></svg>
                                                                Ver
                                                            </button>
                                                            <a href={monoUrl} target="_blank" rel="noopener"
                                                                style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '2px 7px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.25)', borderRadius: 5, fontSize: 11, fontWeight: 600, color: '#3b82f6', textDecoration: 'none', whiteSpace: 'nowrap' }}
                                                            >
                                                                <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 8L8 2M5 2h3v3" stroke="#3b82f6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                                                PDF
                                                            </a>
                                                        </div>
                                                    ) : '—'}
                                                </td>
                                            );
                                        })()}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            {/* PDF Lightbox */}
            {pdfLightbox && (
                <div
                    style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.88)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}
                    onClick={e => { if (e.target === e.currentTarget) setPdfLightbox(null); }}
                >
                    <div style={{ width: 'min(96vw,900px)', height: '90vh', display: 'flex', flexDirection: 'column', borderRadius: 12, overflow: 'hidden', boxShadow: '0 8px 48px rgba(0,0,0,0.6)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#1c1c1e' }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>{pdfLightbox.name} — Monografia</span>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <a href={pdfLightbox.url} target="_blank" rel="noopener"
                                    style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: 'rgba(255,255,255,0.12)', borderRadius: 7, color: '#fff', fontSize: 11, fontWeight: 600, textDecoration: 'none', border: '1px solid rgba(255,255,255,0.18)' }}
                                >
                                    <svg width="11" height="11" viewBox="0 0 10 10" fill="none"><path d="M2 8L8 2M5 2h3v3" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                    Abrir em nova aba
                                </a>
                                <button onClick={() => setPdfLightbox(null)}
                                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 7, color: '#fff', fontSize: 15, cursor: 'pointer' }}
                                >✕</button>
                            </div>
                        </div>
                        <iframe src={pdfLightbox.url} style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default AttributeTable;

