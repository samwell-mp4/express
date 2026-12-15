import React, { useState, useEffect, useMemo } from 'react';
import {
    Search, RefreshCw, Filter, Check, Copy, ExternalLink, Download,
    LayoutGrid, LayoutList, Clock, AlertTriangle,
    FileText, Smartphone, Eye, MessageSquare,
    CheckCircle2, X, Tag, Trash2, CheckSquare, Square, Calendar,
    ChevronLeft, ChevronRight, Sparkles
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { InfobipAccountTemplate } from '../types';
import { templateService, TemplateLifecycleJob } from '../services/templateService';

interface TemplateGalleryProps {
    onSelectTemplateForDispatch?: (templateName: string) => void;
    onStartDeleteJob?: (templates: InfobipAccountTemplate[], mode: 'delete' | 'clean_paused') => void;
}

type DateRangePreset = 'today' | '7days' | '14days' | '30days' | 'older30' | 'older60' | 'all' | 'custom';

const getTemplateKey = (t: InfobipAccountTemplate) => `${t.name}::${t._sender || t.id || ''}`;

export const TemplateGallery: React.FC<TemplateGalleryProps> = ({
    onSelectTemplateForDispatch,
    onStartDeleteJob
}) => {
    // State
    const [templates, setTemplates] = useState<InfobipAccountTemplate[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [lastSyncTime, setLastSyncTime] = useState<string>('');
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [selectedTemplateForModal, setSelectedTemplateForModal] = useState<InfobipAccountTemplate | null>(null);

    // Selection & Deletion State
    const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
    const [isDeleting, setIsDeleting] = useState<boolean>(false);
    const [deletingKey, setDeletingKey] = useState<string | null>(null);
    const [confirmBulkModal, setConfirmBulkModal] = useState<InfobipAccountTemplate[] | null>(null);

    // View & Pagination Options
    const [subTab, setSubTab] = useState<'all' | 'paused' | 'deleted'>('all');
    const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');
    const [dateRange, setDateRange] = useState<DateRangePreset>('all');
    const [startDate, setStartDate] = useState<string>('');
    const [endDate, setEndDate] = useState<string>('');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [pageSize, setPageSize] = useState<number>(24);

    // Filters
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [filterStatus, setFilterStatus] = useState<string>('ALL');
    const [filterSenderDropdown, setFilterSenderDropdown] = useState<string>('ALL');
    const [filterCategory, setFilterCategory] = useState<string>('ALL');
    const [filterFormat, setFilterFormat] = useState<'ALL' | 'MEDIA' | 'TEXT'>('ALL');
    const [filterAutoDeleteOnly, setFilterAutoDeleteOnly] = useState<boolean>(false);

    // Lifecycle jobs (Auto-exclusão 1h + Monitoramento de Pausados + Marketing)
    const [lifecycleJobs, setLifecycleJobs] = useState<TemplateLifecycleJob[]>([]);
    const [recentAutoDeleted, setRecentAutoDeleted] = useState<TemplateLifecycleJob[]>([]);
    const [showAutoDeletedLog, setShowAutoDeletedLog] = useState<boolean>(true);
    const [isFloatingMonitorOpen, setIsFloatingMonitorOpen] = useState<boolean>(false);
    const [isFloatingMonitorMinimized, setIsFloatingMonitorMinimized] = useState<boolean>(false);
    const [nowTick, setNowTick] = useState<number>(() => Date.now());
    const [isCleaningPaused, setIsCleaningPaused] = useState<boolean>(false);

    // Dedicated Sender Phone Search
    const [senderSearchInput, setSenderSearchInput] = useState<string>('');
    const [activeSenderFilter, setActiveSenderFilter] = useState<string | null>(null);
    const [isSearchingSender, setIsSearchingSender] = useState<boolean>(false);

    const showToast = (msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3000);
    };

    const handleSearchSender = async (targetNumber?: string) => {
        const raw = (targetNumber !== undefined ? targetNumber : senderSearchInput).trim();
        if (!raw) {
            setActiveSenderFilter(null);
            return;
        }
        setIsSearchingSender(true);
        try {
            const res = await templateService.fetchTemplatesBySender(raw, true);
            if (res.templates && res.templates.length > 0) {
                // Mesclar templates encontrados na lista geral mantendo os existentes
                setTemplates(prev => {
                    const map = new Map<string, InfobipAccountTemplate>();
                    for (const t of res.templates) map.set(t.name, t);
                    for (const t of prev) {
                        if (!map.has(t.name)) map.set(t.name, t);
                    }
                    return Array.from(map.values());
                });
                setActiveSenderFilter(raw);
                setSenderSearchInput(raw);
                showToast(`✓ ${res.templates.length} templates carregados para o remetente ${raw}!`);
            } else {
                showToast(`⚠️ Nenhum template retornado para o número ${raw} na BM do Luiz.`);
            }
        } catch (e: any) {
            console.error('Erro ao buscar remetente:', e);
            showToast(`Erro ao buscar: ${e.message}`);
        } finally {
            setIsSearchingSender(false);
        }
    };

    const handleClearSenderFilter = () => {
        setSenderSearchInput('');
        setActiveSenderFilter(null);
    };

    const loadLifecycleJobs = async () => {
        const { jobs, recentCompleted } = await templateService.getLifecycleJobs();
        setLifecycleJobs(jobs);
        setRecentAutoDeleted(recentCompleted);

        const hasPendingReview = jobs.some(
            j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING'
        );
        if (hasPendingReview) {
            setIsFloatingMonitorOpen(true);
        }

        if (recentCompleted.length > 0) {
            const completedNames = new Set(recentCompleted.map(c => c.template_name));
            setTemplates(prev => prev.filter(t => !completedNames.has(t.name)));
        }
    };

    // Load all recent/historical templates + lifecycle jobs on mount
    useEffect(() => {
        const cached = templateService.getCached();
        setTemplates(cached.templates);
        setLastSyncTime(cached.timestamp);
        setIsLoading(false);

        syncTemplates(false);
        loadLifecycleJobs();

        const onDeleted = (e: Event) => {
            const deletedList = (e as CustomEvent<string[]>).detail || [];
            if (deletedList.length > 0) {
                const delSet = new Set(deletedList);
                setTemplates(prev => prev.filter(t => !delSet.has(t.name) && !delSet.has(t.id)));
            }
            setSelectedKeys(new Set());
            loadLifecycleJobs();
        };
        window.addEventListener('meta_templates_deleted', onDeleted);
        const lifecycleTimer = setInterval(() => {
            loadLifecycleJobs();
        }, 6000);
        return () => {
            window.removeEventListener('meta_templates_deleted', onDeleted);
            clearInterval(lifecycleTimer);
        };
    }, []);

    // Timer de contagem regressiva (1s) somente quando há jobs com auto_delete_at
    const hasAutoDeleteJobs = useMemo(
        () => lifecycleJobs.some(j => !!j.auto_delete_at),
        [lifecycleJobs]
    );
    useEffect(() => {
        if (!hasAutoDeleteJobs) return;
        const interval = setInterval(() => setNowTick(Date.now()), 1000);
        return () => clearInterval(interval);
    }, [hasAutoDeleteJobs]);

    const lifecycleByTemplateName = useMemo(() => {
        const map = new Map<string, TemplateLifecycleJob>();
        for (const j of lifecycleJobs) {
            map.set(j.template_name, j);
        }
        return map;
    }, [lifecycleJobs]);

    const formatCountdown = (isoDate?: string | null) => {
        if (!isoDate) return null;
        const diffMs = new Date(isoDate).getTime() - nowTick;
        if (diffMs <= 0) return 'Excluindo em breve...';
        const totalSec = Math.floor(diffMs / 1000);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        if (mins >= 60) {
            const hrs = Math.floor(mins / 60);
            const remMins = mins % 60;
            return `${hrs}h ${String(remMins).padStart(2, '0')}m`;
        }
        return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    };

    const isPausedStatus = (status?: string) => String(status || '').toUpperCase().includes('PAUSED');

    const syncTemplates = async (showNotification = true) => {
        if (showNotification) setIsLoading(true);
        try {
            const [res] = await Promise.all([
                templateService.fetchRecentTemplates('2025-01-01T00:00:00Z', true),
                loadLifecycleJobs()
            ]);
            setTemplates(res.templates);
            setLastSyncTime(res.timestamp);
            if (showNotification) {
                showToast(`Sincronização concluída! ${res.templates.length} templates carregados.`);
            }
        } catch (err: any) {
            console.error('Erro ao sincronizar templates:', err);
            showToast('Erro ao sincronizar templates com a Infobip.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopy = (text: string, id: string, label: string) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        showToast(`${label} copiado!`);
        setTimeout(() => setCopiedId(null), 1800);
    };

    // Lista dinâmica de remetentes disponíveis nos templates carregados
    const availableSenders = useMemo(() => {
        const map = new Map<string, string>();
        for (const t of templates) {
            const clean = (t._sender || '').replace(/\D/g, '');
            if (clean) {
                map.set(clean, t._senderFormatted || t._sender || clean);
            }
        }
        return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
    }, [templates]);

    // Filter templates
    const filteredTemplates = useMemo(() => {
        const now = Date.now();
        const DAY_MS = 24 * 60 * 60 * 1000;
        const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
        const endMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;

        return templates.filter(t => {
            // Sender number search (busca dedicada)
            if (activeSenderFilter) {
                const cleanFilter = activeSenderFilter.replace(/\D/g, '');
                const tSender = (t._sender || '').replace(/\D/g, '');
                const tFormatted = (t._senderFormatted || '').replace(/\D/g, '');
                const matchSender = tSender.includes(cleanFilter) ||
                    tFormatted.includes(cleanFilter) ||
                    (t.businessName || '').toLowerCase().includes(cleanFilter.toLowerCase()) ||
                    (t.name || '').toLowerCase().includes(cleanFilter.toLowerCase());
                if (!matchSender) return false;
            }

            // Sender dropdown filter
            if (filterSenderDropdown !== 'ALL') {
                const tSender = (t._sender || '').replace(/\D/g, '');
                if (tSender !== filterSenderDropdown) return false;
            }

            // Date filter (presets + custom range)
            const itemDate = new Date(t.lastUpdatedAt || t.createdAt || 0).getTime();
            if (dateRange === 'today' && itemDate < now - DAY_MS) return false;
            if (dateRange === '7days' && itemDate < now - 7 * DAY_MS) return false;
            if (dateRange === '14days' && itemDate < now - 14 * DAY_MS) return false;
            if (dateRange === '30days' && itemDate < now - 30 * DAY_MS) return false;
            if (dateRange === 'older30' && itemDate >= now - 30 * DAY_MS) return false;
            if (dateRange === 'older60' && itemDate >= now - 60 * DAY_MS) return false;
            if (dateRange === 'custom') {
                if (startMs !== null && itemDate < startMs) return false;
                if (endMs !== null && itemDate > endMs) return false;
            }

            // Status filter
            const stUpper = (t.status || '').toUpperCase();
            if (filterStatus === 'PAUSED_GROUP') {
                if (!stUpper.includes('PAUSED')) return false;
            } else if (filterStatus === 'REJECTED_GROUP') {
                if (stUpper !== 'REJECTED' && stUpper !== 'DISABLED' && !stUpper.includes('PAUSED')) return false;
            } else if (filterStatus !== 'ALL' && t.status !== filterStatus) {
                return false;
            }

            // Auto-delete 1h filter
            if (filterAutoDeleteOnly) {
                const job = lifecycleByTemplateName.get(t.name);
                if (!job?.auto_delete_at) return false;
            }

            // Category filter
            if (filterCategory !== 'ALL' && t.category !== filterCategory) {
                return false;
            }

            // Format filter (Media vs Text)
            const headerFormat = t.structure?.header?.format;
            const hasMedia = !!headerFormat && headerFormat !== 'TEXT' && headerFormat !== 'NONE';
            if (filterFormat === 'MEDIA' && !hasMedia) return false;
            if (filterFormat === 'TEXT' && hasMedia) return false;

            // Search query
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const matchName = t.name.toLowerCase().includes(q);
                const matchBm = (t.businessName || '').toLowerCase().includes(q);
                const matchBody = (t.structure?.body?.text || '').toLowerCase().includes(q);
                const matchSender = (t._senderFormatted || t._sender || '').toLowerCase().includes(q);
                const matchButtons = (t.structure?.buttons || []).some(b =>
                    (b.text || '').toLowerCase().includes(q) || (b.url || '').toLowerCase().includes(q)
                );

                if (!matchName && !matchBm && !matchBody && !matchSender && !matchButtons) {
                    return false;
                }
            }

            return true;
        }).sort((a, b) => {
            const timeA = new Date(a.lastUpdatedAt || a.createdAt || 0).getTime();
            const timeB = new Date(b.lastUpdatedAt || b.createdAt || 0).getTime();
            return timeB - timeA;
        });
    }, [templates, dateRange, startDate, endDate, filterStatus, filterSenderDropdown, filterCategory, filterFormat, filterAutoDeleteOnly, lifecycleByTemplateName, searchQuery, activeSenderFilter]);

    // Reset page when filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [dateRange, startDate, endDate, filterStatus, filterSenderDropdown, filterCategory, filterFormat, filterAutoDeleteOnly, searchQuery, activeSenderFilter, pageSize]);

    const totalPages = Math.max(1, Math.ceil(filteredTemplates.length / pageSize));
    const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
    const paginatedTemplates = useMemo(() => {
        const start = (safeCurrentPage - 1) * pageSize;
        return filteredTemplates.slice(start, start + pageSize);
    }, [filteredTemplates, safeCurrentPage, pageSize]);

    // Selection helpers
    const toggleSelectTemplate = (t: InfobipAccountTemplate) => {
        const key = getTemplateKey(t);
        setSelectedKeys(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const isAllPageSelected = paginatedTemplates.length > 0 && paginatedTemplates.every(t => selectedKeys.has(getTemplateKey(t)));
    const toggleSelectPage = () => {
        setSelectedKeys(prev => {
            const next = new Set(prev);
            if (isAllPageSelected) {
                paginatedTemplates.forEach(t => next.delete(getTemplateKey(t)));
            } else {
                paginatedTemplates.forEach(t => next.add(getTemplateKey(t)));
            }
            return next;
        });
    };

    const selectAllFiltered = () => {
        setSelectedKeys(new Set(filteredTemplates.map(getTemplateKey)));
    };

    const selectAllRejectedInView = () => {
        const rejectedKeys = filteredTemplates
            .filter(t => ['REJECTED', 'DISABLED'].includes((t.status || '').toUpperCase()) || isPausedStatus(t.status))
            .map(getTemplateKey);
        if (rejectedKeys.length === 0) {
            showToast('Nenhum template rejeitado/desativado nos filtros atuais.');
            return;
        }
        setSelectedKeys(new Set(rejectedKeys));
        showToast(`${rejectedKeys.length} template(s) rejeitado(s)/pausado(s) selecionado(s).`);
    };

    const pausedTemplatesInView = useMemo(
        () => filteredTemplates.filter(t => isPausedStatus(t.status)),
        [filteredTemplates]
    );

    const selectAllPausedInView = () => {
        if (pausedTemplatesInView.length === 0) {
            showToast('Nenhum template pausado (FIRST_PAUSED / SECOND_PAUSED) nos filtros atuais.');
            return;
        }
        setSelectedKeys(new Set(pausedTemplatesInView.map(getTemplateKey)));
        showToast(`${pausedTemplatesInView.length} template(s) pausado(s) selecionado(s) para remoção de mídia e exclusão.`);
    };

    const handleCleanPausedBulk = async (targetList?: InfobipAccountTemplate[]) => {
        const list = targetList || selectedTemplatesList;
        if (list.length === 0) return;
        if (!window.confirm(`Remover mídia (foto/vídeo), salvar e excluir ${list.length} template(s) selecionado(s) na Infobip/Meta?`)) {
            return;
        }
        if (onStartDeleteJob) {
            onStartDeleteJob(list, 'clean_paused');
            setSelectedKeys(new Set());
            return;
        }
        setIsCleaningPaused(true);
        try {
            const res = await templateService.cleanAndDeletePausedTemplates(list);
            if (res.success) {
                const deletedNames = new Set((res.deleted || []).map(d => d.name || d.id));
                setTemplates(prev => prev.filter(t => !deletedNames.has(t.name) && !deletedNames.has(t.id)));
                setSelectedKeys(new Set());
                loadLifecycleJobs();
                if (res.failedCount > 0) {
                    showToast(`⚠️ ${res.deletedCount} limpo(s) e excluído(s), ${res.failedCount} falhou(aram).`);
                } else {
                    showToast(`✓ ${res.deletedCount} template(s) tiveram a mídia removida e foram excluídos!`);
                }
            } else {
                showToast(`❌ Erro ao limpar pausados: ${res.error || 'Falha na API'}`);
            }
        } catch (err: any) {
            showToast(`❌ Erro: ${err.message}`);
        } finally {
            setIsCleaningPaused(false);
        }
    };

    const handleCancelAutoDelete = async (t: InfobipAccountTemplate) => {
        const ok = await templateService.cancelAutoDelete(t.name, t._sender);
        if (ok) {
            setLifecycleJobs(prev => prev.map(j => j.template_name === t.name ? { ...j, auto_delete_at: null } : j));
            showToast(`✓ Auto-exclusão de 1h cancelada para "${t.name}".`);
        }
    };

    const selectedTemplatesList = useMemo(() => {
        return templates.filter(t => selectedKeys.has(getTemplateKey(t)));
    }, [templates, selectedKeys]);

    // Single Delete
    const handleDeleteSingle = async (t: InfobipAccountTemplate) => {
        if (!window.confirm(`Deseja excluir permanentemente o template "${t.name}" da Meta/Infobip?`)) {
            return;
        }
        const key = getTemplateKey(t);
        setDeletingKey(key);
        try {
            let res = await templateService.deleteTemplate(t);
            if (!res.success && (res.error || '').toLowerCase().includes('remetente')) {
                const manualSender = window.prompt(
                    `O remetente da conta "${t.businessName || 'WABA'}" não foi detectado automaticamente.\n\nDigite o número WhatsApp do remetente (com DDI, ex: 5511999999999) para excluir "${t.name}":`
                );
                const cleanManual = (manualSender || '').replace(/\D/g, '');
                if (cleanManual.length >= 8) {
                    res = await templateService.deleteTemplate({ ...t, _sender: cleanManual });
                }
            }

            if (res.success) {
                setTemplates(prev => prev.filter(item => getTemplateKey(item) !== key));
                setSelectedKeys(prev => {
                    const next = new Set(prev);
                    next.delete(key);
                    return next;
                });
                if (selectedTemplateForModal && getTemplateKey(selectedTemplateForModal) === key) {
                    setSelectedTemplateForModal(null);
                }
                loadLifecycleJobs();
                showToast(`✓ Template "${t.name}" excluído com sucesso!`);
            } else {
                showToast(`❌ Erro ao excluir "${t.name}": ${res.error || 'Falha na API'}`);
            }
        } catch (err: any) {
            showToast(`❌ Erro ao excluir: ${err.message}`);
        } finally {
            setDeletingKey(null);
        }
    };

    // Bulk Delete
    const handleExecuteBulkDelete = async () => {
        if (!confirmBulkModal || confirmBulkModal.length === 0) return;
        if (onStartDeleteJob) {
            const list = [...confirmBulkModal];
            setConfirmBulkModal(null);
            setSelectedKeys(new Set());
            onStartDeleteJob(list, 'delete');
            return;
        }
        setIsDeleting(true);
        try {
            const res = await templateService.bulkDeleteTemplates(confirmBulkModal);
            if (res.success) {
                const deletedNames = new Set((res.deleted || []).map(d => d.name || d.id));
                setTemplates(prev => prev.filter(t => !deletedNames.has(t.name) && !deletedNames.has(t.id)));
                setSelectedKeys(new Set());
                setConfirmBulkModal(null);
                if (res.failedCount > 0) {
                    showToast(`⚠️ ${res.deletedCount} excluído(s), ${res.failedCount} falhou(aram).`);
                } else {
                    showToast(`✓ ${res.deletedCount} template(s) excluído(s) em massa com sucesso!`);
                }
            } else {
                showToast(`❌ Erro na exclusão em massa: ${res.error || 'Falha na API'}`);
            }
        } catch (err: any) {
            showToast(`❌ Erro: ${err.message}`);
        } finally {
            setIsDeleting(false);
        }
    };

    // Metrics HUD
    const metrics = useMemo(() => {
        let approved = 0;
        let pending = 0;
        let rejected = 0;
        let utility = 0;
        let marketing = 0;

        for (const t of filteredTemplates) {
            if (t.status === 'APPROVED') approved++;
            else if (t.status === 'PENDING') pending++;
            else rejected++;

            if (t.category === 'UTILITY') utility++;
            else if (t.category === 'MARKETING') marketing++;
        }

        return {
            total: filteredTemplates.length,
            approved,
            pending,
            rejected,
            utility,
            marketing
        };
    }, [filteredTemplates]);

    // Export to Excel
    const handleExportExcel = () => {
        if (filteredTemplates.length === 0) {
            showToast('Nenhum template para exportar.');
            return;
        }

        const dataForExport = filteredTemplates.map(t => ({
            'Nome do Template': t.name,
            'Status': t.status,
            'Categoria': t.category,
            'Idioma': t.language,
            'Conta/BM': t.businessName || t._account || 'BM do Luiz',
            'Header': t.structure?.header?.format || 'Nenhum',
            'Texto da Mensagem': t.structure?.body?.text || '',
            'Botões': (t.structure?.buttons || []).map(b => `${b.text} (${b.url || b.type})`).join(' | '),
            'Criado Em': t.createdAt ? new Date(t.createdAt).toLocaleString('pt-BR') : '',
            'Atualizado Em': t.lastUpdatedAt ? new Date(t.lastUpdatedAt).toLocaleString('pt-BR') : ''
        }));

        const ws = XLSX.utils.json_to_sheet(dataForExport);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Templates Meta');
        const filename = `Templates_Meta_${dateRange}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        XLSX.writeFile(wb, filename);
        showToast(`Planilha ${filename} baixada com sucesso!`);
    };

    // Helper to format body text with highlighted variables
    const renderFormattedBodyText = (text: string) => {
        if (!text) return <span style={{ color: 'var(--text-dim)' }}>Sem texto</span>;
        const parts = text.split(/(\{\{\d+\}\})/g);
        return parts.map((part, idx) => {
            if (/^\{\{\d+\}\}$/.test(part)) {
                return (
                    <span
                        key={idx}
                        style={{
                            background: '#dcfce7',
                            color: '#15803d',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            fontWeight: 800,
                            fontFamily: 'monospace',
                            fontSize: '0.85em',
                            border: '1px solid #bbf7d0',
                            display: 'inline-block',
                            margin: '0 2px'
                        }}
                    >
                        {part}
                    </span>
                );
            }
            return part;
        });
    };

    const hasActiveFilters =
        searchQuery !== '' ||
        filterStatus !== 'ALL' ||
        filterSenderDropdown !== 'ALL' ||
        filterCategory !== 'ALL' ||
        filterFormat !== 'ALL' ||
        filterAutoDeleteOnly ||
        dateRange !== 'all' ||
        startDate !== '' ||
        endDate !== '' ||
        activeSenderFilter !== null;

    const clearFilters = () => {
        setSearchQuery('');
        setFilterStatus('ALL');
        setFilterSenderDropdown('ALL');
        setFilterCategory('ALL');
        setFilterFormat('ALL');
        setFilterAutoDeleteOnly(false);
        setDateRange('all');
        setStartDate('');
        setEndDate('');
        handleClearSenderFilter();
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Overlay de bloqueio em exclusão individual */}
            {deletingKey && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.55)',
                    backdropFilter: 'blur(3px)',
                    zIndex: 99998,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px'
                }}>
                    <div style={{
                        background: '#ffffff',
                        padding: '22px 28px',
                        borderRadius: '12px',
                        boxShadow: '0 20px 35px rgba(0,0,0,0.25)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        fontSize: '14px',
                        fontWeight: 700,
                        color: '#0f172a'
                    }}>
                        <RefreshCw size={20} className="spin-animation" color="#dc2626" />
                        <span>Excluindo template na Infobip... Aguarde</span>
                    </div>
                </div>
            )}

            {/* Toast Notification */}
            {toastMessage && (
                <div style={{
                    position: 'fixed',
                    bottom: '24px',
                    right: '24px',
                    background: '#0f172a',
                    color: '#ffffff',
                    padding: '12px 20px',
                    borderRadius: '10px',
                    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)',
                    zIndex: 9999,
                    fontSize: '0.86rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                }}>
                    <Check size={16} color="#10b981" />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* Header Bar */}
            <div className="glass-panel" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', borderRadius: '8px' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span className="badge badge-approved">
                            Meta Templates
                        </span>
                        {lastSyncTime && (
                            <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                                Sincronizado: {new Date(lastSyncTime).toLocaleTimeString('pt-BR')}
                            </span>
                        )}
                    </div>
                    <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-main)', letterSpacing: '-0.2px', margin: 0 }}>
                        Templates Aprovados &amp; Pendentes
                    </h2>
                    <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                        Gerenciamento oficial de templates WhatsApp via Infobip (BM do Luiz).
                    </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {/* View Switcher */}
                    <div style={{ display: 'flex', background: '#f1f5f9', padding: '2px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                        <button
                            onClick={() => setViewMode('table')}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '5px 10px',
                                borderRadius: '4px',
                                border: 'none',
                                background: viewMode === 'table' ? '#ffffff' : 'transparent',
                                color: viewMode === 'table' ? 'var(--text-main)' : 'var(--text-muted)',
                                fontWeight: viewMode === 'table' ? 600 : 400,
                                fontSize: '12.5px',
                                cursor: 'pointer',
                                boxShadow: viewMode === 'table' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none'
                            }}
                        >
                            <LayoutList size={13} />
                            Lista
                        </button>
                        <button
                            onClick={() => setViewMode('cards')}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '5px 10px',
                                borderRadius: '4px',
                                border: 'none',
                                background: viewMode === 'cards' ? '#ffffff' : 'transparent',
                                color: viewMode === 'cards' ? 'var(--text-main)' : 'var(--text-muted)',
                                fontWeight: viewMode === 'cards' ? 600 : 400,
                                fontSize: '12.5px',
                                cursor: 'pointer',
                                boxShadow: viewMode === 'cards' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none'
                            }}
                        >
                            <LayoutGrid size={13} />
                            Cards
                        </button>
                    </div>

                    {/* Export Button */}
                    <button
                        className="btn-secondary"
                        onClick={handleExportExcel}
                        style={{ height: '34px', padding: '0 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                        <Download size={13} />
                        Exportar Excel
                    </button>

                    {/* Sync Button */}
                    <button
                        className="btn-primary"
                        onClick={() => syncTemplates(true)}
                        disabled={isLoading}
                        style={{ height: '34px', padding: '0 14px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                        <RefreshCw size={13} className={isLoading ? 'spin-animation' : ''} />
                        {isLoading ? 'Sincronizando...' : 'Sincronizar'}
                    </button>
                </div>
            </div>

            {/* Sub-Tabs de Controle: Todos / Pausados / Excluídos */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '8px 12px'
            }}>
                {[
                    {
                        id: 'all' as const,
                        label: `📋 Todos os Templates (${templates.length})`,
                        activeBg: '#ecfdf5',
                        activeColor: '#059669',
                        activeBorder: '#a7f3d0'
                    },
                    {
                        id: 'paused' as const,
                        label: `⏸️ Pausados (${templates.filter(t => isPausedStatus(t.status)).length})`,
                        activeBg: '#fffbeb',
                        activeColor: '#b45309',
                        activeBorder: '#fcd34d'
                    },
                    {
                        id: 'deleted' as const,
                        label: `🗑️ Excluídos / Histórico (${recentAutoDeleted.length})`,
                        activeBg: '#fef2f2',
                        activeColor: '#dc2626',
                        activeBorder: '#fca5a5'
                    }
                ].map(tab => {
                    const isActive = subTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setSubTab(tab.id);
                                if (tab.id === 'paused') setFilterStatus('PAUSED_GROUP');
                                else if (tab.id === 'all' && filterStatus === 'PAUSED_GROUP') setFilterStatus('ALL');
                            }}
                            style={{
                                padding: '7px 14px',
                                borderRadius: '6px',
                                fontSize: '12.5px',
                                fontWeight: isActive ? 700 : 500,
                                border: `1px solid ${isActive ? tab.activeBorder : 'var(--border-subtle)'}`,
                                background: isActive ? tab.activeBg : '#f8fafc',
                                color: isActive ? tab.activeColor : 'var(--text-muted)',
                                cursor: 'pointer',
                                transition: 'all 120ms ease'
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {subTab === 'deleted' ? (
                <div className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
                    <div style={{
                        padding: '14px 18px',
                        background: '#fef2f2',
                        borderBottom: '1px solid #fecaca',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px'
                    }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '14.5px', fontWeight: 700, color: '#991b1b' }}>
                                Histórico de Templates Excluídos (Pausados / Marketing / Auto-Exclusão 1h / Manual)
                            </h3>
                            <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#b91c1c' }}>
                                Controle dos templates removidos automaticamente pelo sistema ou manualmente nas últimas 48h.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => loadLifecycleJobs()}
                            className="btn-secondary"
                            style={{ height: '30px', padding: '0 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' }}
                        >
                            <RefreshCw size={12} /> Atualizar Histórico
                        </button>
                    </div>

                    {recentAutoDeleted.length === 0 ? (
                        <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                            Nenhum template excluído registrado nas últimas 48 horas.
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid var(--border-subtle)' }}>
                                        <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>Nome do Template</th>
                                        <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>Remetente</th>
                                        <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>Motivo da Exclusão</th>
                                        <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>Excluído Em</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recentAutoDeleted.map((item, idx) => (
                                        <tr key={item.id || idx} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                                            <td style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-main)' }}>
                                                {item.template_name}
                                            </td>
                                            <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>
                                                {item.sender || '—'}
                                            </td>
                                            <td style={{ padding: '10px 14px' }}>
                                                {item.reason === 'AUTO_DELETED_MARKETING' ? (
                                                    <span className="badge" style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5' }}>
                                                        🚨 Virou MARKETING (Auto-excluído)
                                                    </span>
                                                ) : item.reason?.startsWith('AUTO_PAUSED_') ? (
                                                    <span className="badge" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fcd34d' }}>
                                                        ⏸️ Pausado ({item.reason.replace('AUTO_PAUSED_', '')}) • Mídia Removida
                                                    </span>
                                                ) : item.reason === 'MANUAL_CLEAN_PAUSED_MEDIA_STRIPPED' ? (
                                                    <span className="badge" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fcd34d' }}>
                                                        🧹 Pausado • Mídia Removida + Excluído
                                                    </span>
                                                ) : item.reason === 'MANUAL_CLEAN_PAUSED' ? (
                                                    <span className="badge" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fcd34d' }}>
                                                        ⏸️ Pausado • Excluído
                                                    </span>
                                                ) : item.reason === 'AUTO_DELETE_1H' ? (
                                                    <span className="badge" style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}>
                                                        ⏱️ Auto-exclusão (1 hora)
                                                    </span>
                                                ) : (
                                                    <span className="badge" style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1' }}>
                                                        🗑️ Exclusão Manual
                                                    </span>
                                                )}
                                            </td>
                                            <td style={{ padding: '10px 14px', color: 'var(--text-dim)', fontSize: '0.78rem' }}>
                                                {item.completed_at ? new Date(item.completed_at).toLocaleString('pt-BR') : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            ) : (
                <>

            {/* Date Range Selector Bar */}
            <div style={{
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Calendar size={14} color="var(--primary-color)" />
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Filtro por Data:
                        </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {[
                            { id: 'today', label: 'Hoje (24h)', badge: null },
                            { id: '7days', label: 'Últimos 7 dias', badge: null },
                            { id: '14days', label: 'Últimos 14 dias', badge: null },
                            { id: '30days', label: 'Últimos 30 dias', badge: null },
                            { id: 'older30', label: 'Antigos (> 30d)', badge: 'Limpeza' },
                            { id: 'older60', label: 'Antigos (> 60d)', badge: 'Limpeza' },
                            { id: 'all', label: 'Todos', badge: null }
                        ].map(r => {
                            const isSelected = dateRange === r.id;
                            return (
                                <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => {
                                        setDateRange(r.id as DateRangePreset);
                                        if (r.id !== 'custom') {
                                            setStartDate('');
                                            setEndDate('');
                                        }
                                    }}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '5px 10px',
                                        borderRadius: '6px',
                                        border: `1px solid ${isSelected ? 'var(--primary-color)' : 'var(--border-subtle)'}`,
                                        background: isSelected ? 'var(--primary-light)' : '#ffffff',
                                        color: isSelected ? 'var(--primary-color)' : 'var(--text-muted)',
                                        fontWeight: isSelected ? 600 : 400,
                                        fontSize: '12px',
                                        cursor: 'pointer',
                                        transition: 'all 120ms ease'
                                    }}
                                >
                                    <span>{r.label}</span>
                                    {r.badge && (
                                        <span style={{
                                            background: isSelected ? '#dc2626' : '#fef2f2',
                                            color: isSelected ? '#ffffff' : '#dc2626',
                                            padding: '1px 5px',
                                            borderRadius: '4px',
                                            fontSize: '10px',
                                            fontWeight: 600
                                        }}>
                                            {r.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Custom Date Inputs */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500 }}>Intervalo Personalizado:</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <label style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>De:</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => {
                                setStartDate(e.target.value);
                                setDateRange('custom');
                            }}
                            style={{
                                height: '30px',
                                padding: '0 8px',
                                borderRadius: '6px',
                                border: '1px solid #d1d5db',
                                fontSize: '12px',
                                color: 'var(--text-main)'
                            }}
                        />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <label style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>Até:</label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => {
                                setEndDate(e.target.value);
                                setDateRange('custom');
                            }}
                            style={{
                                height: '30px',
                                padding: '0 8px',
                                borderRadius: '6px',
                                border: '1px solid #d1d5db',
                                fontSize: '12px',
                                color: 'var(--text-main)'
                            }}
                        />
                    </div>
                    {(startDate || endDate) && (
                        <button
                            type="button"
                            onClick={() => {
                                setStartDate('');
                                setEndDate('');
                                setDateRange('all');
                            }}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#dc2626',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                textDecoration: 'underline'
                            }}
                        >
                            Limpar Datas
                        </button>
                    )}
                </div>
            </div>

            {/* Sub-Tabs de Controle: Todos / Pausados / Excluídos */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '8px 12px'
            }}>
                {[
                    {
                        id: 'all' as const,
                        label: `📋 Todos os Templates (${templates.length})`,
                        activeBg: '#ecfdf5',
                        activeColor: '#059669',
                        activeBorder: '#a7f3d0'
                    },
                    {
                        id: 'paused' as const,
                        label: `⏸️ Pausados (${templates.filter(t => isPausedStatus(t.status)).length})`,
                        activeBg: '#fffbeb',
                        activeColor: '#b45309',
                        activeBorder: '#fcd34d'
                    },
                    {
                        id: 'deleted' as const,
                        label: `🗑️ Excluídos / Histórico (${recentAutoDeleted.length})`,
                        activeBg: '#fef2f2',
                        activeColor: '#dc2626',
                        activeBorder: '#fca5a5'
                    }
                ].map(tab => {
                    const isActive = subTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setSubTab(tab.id);
                                if (tab.id === 'paused') setFilterStatus('PAUSED_GROUP');
                                else if (tab.id === 'all' && filterStatus === 'PAUSED_GROUP') setFilterStatus('ALL');
                            }}
                            style={{
                                padding: '7px 14px',
                                borderRadius: '6px',
                                fontSize: '12.5px',
                                fontWeight: isActive ? 700 : 500,
                                border: `1px solid ${isActive ? tab.activeBorder : 'var(--border-subtle)'}`,
                                background: isActive ? tab.activeBg : '#f8fafc',
                                color: isActive ? tab.activeColor : 'var(--text-muted)',
                                cursor: 'pointer',
                                transition: 'all 120ms ease'
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>


            {/* Metrics HUD Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                {/* Total */}
                <div className="glass-panel" style={{ padding: '14px 16px', background: '#ffffff', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Total Listados
                        </span>
                        <div style={{ background: '#f1f5f9', padding: '4px', borderRadius: '4px', color: 'var(--text-muted)' }}>
                            <FileText size={14} />
                        </div>
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-main)' }}>
                        {metrics.total}
                    </div>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        Templates no período
                    </span>
                </div>

                {/* Aprovados */}
                <div className="glass-panel" style={{ padding: '14px 16px', background: '#ffffff', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Aprovados
                        </span>
                        <div style={{ background: '#f0fdf4', padding: '4px', borderRadius: '4px', color: '#16a34a' }}>
                            <CheckCircle2 size={14} />
                        </div>
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 600, color: '#16a34a' }}>
                        {metrics.approved}
                    </div>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        {metrics.total > 0 ? `${((metrics.approved / metrics.total) * 100).toFixed(0)}% aprovados` : '0%'}
                    </span>
                </div>

                {/* Pendentes */}
                <div className="glass-panel" style={{ padding: '14px 16px', background: '#ffffff', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '11px', color: '#d97706', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Pendentes
                        </span>
                        <div style={{ background: '#fffbeb', padding: '4px', borderRadius: '4px', color: '#d97706' }}>
                            <Clock size={14} />
                        </div>
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 600, color: '#d97706' }}>
                        {metrics.pending}
                    </div>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        Em análise pela Meta
                    </span>
                </div>

                {/* Rejeitados / Outros */}
                <div className="glass-panel" style={{ padding: '14px 16px', background: '#ffffff', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '11px', color: '#dc2626', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Rejeitados
                        </span>
                        <div style={{ background: '#fef2f2', padding: '4px', borderRadius: '4px', color: '#dc2626' }}>
                            <AlertTriangle size={14} />
                        </div>
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 600, color: '#dc2626' }}>
                        {metrics.rejected}
                    </div>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        Recusados ou desativados
                    </span>
                </div>

                {/* Categorias */}
                <div className="glass-panel" style={{ padding: '14px 16px', background: '#ffffff', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '11px', color: '#2563eb', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Categorias
                        </span>
                        <div style={{ background: '#eff6ff', padding: '4px', borderRadius: '4px', color: '#2563eb' }}>
                            <Tag size={14} />
                        </div>
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-main)' }}>
                        {metrics.utility} <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-dim)' }}>Util /</span> {metrics.marketing} <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-dim)' }}>Mkt</span>
                    </div>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        Classificação Meta
                    </span>
                </div>
            </div>

            {/* Sub-Tabs de Controle: Todos / Pausados / Excluídos */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '8px 12px'
            }}>
                {[
                    {
                        id: 'all' as const,
                        label: `📋 Todos os Templates (${templates.length})`,
                        activeBg: '#ecfdf5',
                        activeColor: '#059669',
                        activeBorder: '#a7f3d0'
                    },
                    {
                        id: 'paused' as const,
                        label: `⏸️ Pausados (${templates.filter(t => isPausedStatus(t.status)).length})`,
                        activeBg: '#fffbeb',
                        activeColor: '#b45309',
                        activeBorder: '#fcd34d'
                    },
                    {
                        id: 'deleted' as const,
                        label: `🗑️ Excluídos / Histórico (${recentAutoDeleted.length})`,
                        activeBg: '#fef2f2',
                        activeColor: '#dc2626',
                        activeBorder: '#fca5a5'
                    }
                ].map(tab => {
                    const isActive = subTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setSubTab(tab.id);
                                if (tab.id === 'paused') setFilterStatus('PAUSED_GROUP');
                                else if (tab.id === 'all' && filterStatus === 'PAUSED_GROUP') setFilterStatus('ALL');
                            }}
                            style={{
                                padding: '7px 14px',
                                borderRadius: '6px',
                                fontSize: '12.5px',
                                fontWeight: isActive ? 700 : 500,
                                border: `1px solid ${isActive ? tab.activeBorder : 'var(--border-subtle)'}`,
                                background: isActive ? tab.activeBg : '#f8fafc',
                                color: isActive ? tab.activeColor : 'var(--text-muted)',
                                cursor: 'pointer',
                                transition: 'all 120ms ease'
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>


            {/* DEDICATED SENDER SEARCH BAR (Pesquisa por Número Remetente) */}
            <div className="glass-panel" style={{
                padding: '16px 20px',
                borderRadius: '8px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Smartphone size={16} color="var(--primary-color)" />
                        <div>
                            <h4 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                                Pesquisar Templates por Remetente (BM do Luiz)
                                <span className="badge badge-approved" style={{ height: '18px', padding: '0 5px', fontSize: '10.5px' }}>
                                    Busca Direta
                                </span>
                            </h4>
                        </div>
                    </div>

                    {/* Quick Example Chip */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Atalho:
                        </span>
                        <button
                            type="button"
                            onClick={() => handleSearchSender('+1 555-932-1381')}
                            className="btn-secondary"
                            style={{
                                height: '26px',
                                padding: '0 8px',
                                fontSize: '11.5px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                            }}
                            title="Carregar templates de +1 555-932-1381"
                        >
                            <span>+1 555-932-1381</span>
                        </button>
                    </div>
                </div>

                {/* Sender Search Input & Action Controls */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
                        <Smartphone size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
                        <input
                            type="text"
                            placeholder="Digite o número WhatsApp (ex: +1 555-932-1381 ou 5511...)"
                            value={senderSearchInput}
                            onChange={(e) => setSenderSearchInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleSearchSender(); }}
                            style={{
                                width: '100%',
                                height: '36px',
                                paddingLeft: '32px',
                                paddingRight: '10px',
                                fontSize: '13px',
                                border: '1px solid #d1d5db',
                                borderRadius: '6px',
                                background: '#ffffff',
                                color: 'var(--text-main)',
                                outline: 'none'
                            }}
                        />
                    </div>

                    <button
                        onClick={() => handleSearchSender()}
                        disabled={isSearchingSender}
                        className="btn-primary"
                        style={{
                            height: '36px',
                            padding: '0 16px',
                            fontSize: '13px'
                        }}
                    >
                        {isSearchingSender ? (
                            <>
                                <RefreshCw size={13} className="spin-animation" />
                                <span>Buscando...</span>
                            </>
                        ) : (
                            <>
                                <Search size={14} />
                                <span>Buscar Número</span>
                            </>
                        )}
                    </button>

                    {activeSenderFilter && (
                        <button
                            onClick={handleClearSenderFilter}
                            className="btn-secondary"
                            style={{
                                height: '36px',
                                padding: '0 12px',
                                fontSize: '13px'
                            }}
                        >
                            <X size={14} />
                            <span>Ver Todos</span>
                        </button>
                    )}
                </div>

                {/* Banner when sender filter is active */}
                {activeSenderFilter && (
                    <div style={{
                        marginTop: '10px',
                        padding: '8px 12px',
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        color: '#166534'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Smartphone size={14} />
                            <span>Filtrando por: <strong>{activeSenderFilter}</strong> ({filteredTemplates.length} encontrados)</span>
                        </div>
                        <button
                            onClick={handleClearSenderFilter}
                            style={{ background: 'none', border: 'none', color: '#166534', cursor: 'pointer', fontWeight: 600, textDecoration: 'underline', fontSize: '12px' }}
                        >
                            Limpar
                        </button>
                    </div>
                )}
            </div>

            {/* Smart Filters Bar */}
            <div className="glass-panel" style={{ padding: '14px 18px', background: '#ffffff', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Sparkles size={14} color="var(--primary-color)" />
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                            Filtros Inteligentes Rápidos &amp; Busca
                        </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={toggleSelectPage}
                            className="btn-secondary"
                            style={{ height: '28px', padding: '0 10px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '5px' }}
                        >
                            {isAllPageSelected ? <CheckSquare size={13} color="var(--primary-color)" /> : <Square size={13} />}
                            {isAllPageSelected ? 'Desmarcar Página' : `Selecionar Página (${paginatedTemplates.length})`}
                        </button>

                        {filteredTemplates.length > 0 && (
                            <button
                                type="button"
                                onClick={selectAllFiltered}
                                className="btn-secondary"
                                style={{ height: '28px', padding: '0 10px', fontSize: '11.5px' }}
                            >
                                Selecionar Todos ({filteredTemplates.length})
                            </button>
                        )}

                        {pausedTemplatesInView.length > 0 && (
                            <button
                                type="button"
                                onClick={selectAllPausedInView}
                                style={{
                                    height: '28px',
                                    padding: '0 10px',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    borderRadius: '6px',
                                    border: '1px solid #fde68a',
                                    background: '#fffbeb',
                                    color: '#b45309',
                                    cursor: 'pointer'
                                }}
                                title="Seleciona todos os templates pausados (FIRST_PAUSED / SECOND_PAUSED) para remover mídia e excluir"
                            >
                                ⏸️ Selecionar Pausados ({pausedTemplatesInView.length})
                            </button>
                        )}

                        {metrics.rejected > 0 && (
                            <button
                                type="button"
                                onClick={selectAllRejectedInView}
                                style={{
                                    height: '28px',
                                    padding: '0 10px',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    borderRadius: '6px',
                                    border: '1px solid #fecaca',
                                    background: '#fef2f2',
                                    color: '#dc2626',
                                    cursor: 'pointer'
                                }}
                                title="Seleciona todos os templates rejeitados ou desativados exibidos para exclusão rápida"
                            >
                                🚫 Selecionar Rejeitados ({metrics.rejected})
                            </button>
                        )}

                        {hasActiveFilters && (
                            <button
                                onClick={clearFilters}
                                className="btn-secondary"
                                style={{
                                    height: '28px',
                                    padding: '0 10px',
                                    fontSize: '11.5px',
                                    color: '#dc2626'
                                }}
                            >
                                Limpar Filtros
                            </button>
                        )}
                    </div>
                </div>

                {/* Quick Filter Chips (1-click) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', fontWeight: 500, marginRight: '2px' }}>Atalhos:</span>
                    {[
                        {
                            label: '⏸️ Pausados (First / Second)',
                            active: filterStatus === 'PAUSED_GROUP',
                            onClick: () => setFilterStatus(prev => prev === 'PAUSED_GROUP' ? 'ALL' : 'PAUSED_GROUP'),
                            activeBg: '#fffbeb', activeColor: '#b45309', activeBorder: '#fcd34d'
                        },
                        {
                            label: `⏱️ Auto-exclusão (1h)${lifecycleJobs.filter(j => j.auto_delete_at).length > 0 ? ` (${lifecycleJobs.filter(j => j.auto_delete_at).length})` : ''}`,
                            active: filterAutoDeleteOnly,
                            onClick: () => setFilterAutoDeleteOnly(prev => !prev),
                            activeBg: '#fef2f2', activeColor: '#dc2626', activeBorder: '#fca5a5'
                        },
                        {
                            label: '🚫 Rejeitados / Desativados',
                            active: filterStatus === 'REJECTED_GROUP',
                            onClick: () => setFilterStatus(prev => prev === 'REJECTED_GROUP' ? 'ALL' : 'REJECTED_GROUP'),
                            activeBg: '#fef2f2', activeColor: '#dc2626', activeBorder: '#fca5a5'
                        },
                        {
                            label: '⏳ Pendentes',
                            active: filterStatus === 'PENDING',
                            onClick: () => setFilterStatus(prev => prev === 'PENDING' ? 'ALL' : 'PENDING'),
                            activeBg: '#fffbeb', activeColor: '#b45309', activeBorder: '#fde68a'
                        },
                        {
                            label: '✅ Aprovados',
                            active: filterStatus === 'APPROVED',
                            onClick: () => setFilterStatus(prev => prev === 'APPROVED' ? 'ALL' : 'APPROVED'),
                            activeBg: '#ecfdf5', activeColor: '#059669', activeBorder: '#a7f3d0'
                        },
                        {
                            label: '📢 Marketing',
                            active: filterCategory === 'MARKETING',
                            onClick: () => setFilterCategory(prev => prev === 'MARKETING' ? 'ALL' : 'MARKETING'),
                            activeBg: '#eff6ff', activeColor: '#1d4ed8', activeBorder: '#bfdbfe'
                        },
                        {
                            label: '🔧 Utilidade',
                            active: filterCategory === 'UTILITY',
                            onClick: () => setFilterCategory(prev => prev === 'UTILITY' ? 'ALL' : 'UTILITY'),
                            activeBg: '#eff6ff', activeColor: '#1d4ed8', activeBorder: '#bfdbfe'
                        },
                        {
                            label: '🖼️ Com Mídia',
                            active: filterFormat === 'MEDIA',
                            onClick: () => setFilterFormat(prev => prev === 'MEDIA' ? 'ALL' : 'MEDIA'),
                            activeBg: '#f5f3ff', activeColor: '#6d28d9', activeBorder: '#ddd6fe'
                        },
                        {
                            label: '📝 Apenas Texto',
                            active: filterFormat === 'TEXT',
                            onClick: () => setFilterFormat(prev => prev === 'TEXT' ? 'ALL' : 'TEXT'),
                            activeBg: '#f8fafc', activeColor: '#334155', activeBorder: '#cbd5e1'
                        }
                    ].map((chip, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={chip.onClick}
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                fontSize: '11.5px',
                                fontWeight: chip.active ? 700 : 500,
                                border: `1px solid ${chip.active ? chip.activeBorder : '#e2e8f0'}`,
                                background: chip.active ? chip.activeBg : '#f8fafc',
                                color: chip.active ? chip.activeColor : 'var(--text-muted)',
                                cursor: 'pointer',
                                transition: 'all 120ms ease'
                            }}
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                    {/* Search */}
                    <div style={{ position: 'relative' }}>
                        <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
                        <input
                            type="text"
                            placeholder="Buscar por nome, texto, remetente..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="input-field"
                            style={{ paddingLeft: '36px', height: '38px', fontSize: '0.82rem' }}
                        />
                    </div>

                    {/* Status */}
                    <div>
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="input-field"
                            style={{ height: '38px', fontSize: '0.82rem', fontWeight: 600 }}
                        >
                            <option value="ALL">Status: Todos</option>
                            <option value="PAUSED_GROUP">⏸️ Pausados (FIRST / SECOND_PAUSED)</option>
                            <option value="APPROVED">✅ Aprovados (APPROVED)</option>
                            <option value="PENDING">⏳ Pendentes (PENDING)</option>
                            <option value="REJECTED_GROUP">🚫 Rejeitados / Desativados / Pausados</option>
                            <option value="REJECTED">❌ Somente Rejeitados (REJECTED)</option>
                            <option value="DISABLED">⛔ Desativados (DISABLED)</option>
                            <option value="PAUSED">⏸️ Pausados (PAUSED)</option>
                        </select>
                    </div>

                    {/* Remetente */}
                    <div>
                        <select
                            value={filterSenderDropdown}
                            onChange={(e) => setFilterSenderDropdown(e.target.value)}
                            className="input-field"
                            style={{ height: '38px', fontSize: '0.82rem', fontWeight: 600 }}
                        >
                            <option value="ALL">Remetente: Todos ({availableSenders.length})</option>
                            {availableSenders.map(s => (
                                <option key={s.value} value={s.value}>📱 {s.label}</option>
                            ))}
                        </select>
                    </div>

                    {/* Category */}
                    <div>
                        <select
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                            className="input-field"
                            style={{ height: '38px', fontSize: '0.82rem', fontWeight: 600 }}
                        >
                            <option value="ALL">Categoria: Todas</option>
                            <option value="UTILITY">UTILIDADE (UTILITY)</option>
                            <option value="MARKETING">MARKETING</option>
                            <option value="AUTHENTICATION">AUTENTICAÇÃO</option>
                        </select>
                    </div>

                    {/* Format */}
                    <div>
                        <select
                            value={filterFormat}
                            onChange={(e) => setFilterFormat(e.target.value as any)}
                            className="input-field"
                            style={{ height: '38px', fontSize: '0.82rem', fontWeight: 600 }}
                        >
                            <option value="ALL">Formato: Todos</option>
                            <option value="MEDIA">🖼️ Com Mídia (Imagem/Vídeo/Doc)</option>
                            <option value="TEXT">📝 Apenas Texto</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Sub-Tabs de Controle: Todos / Pausados / Excluídos */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '8px 12px'
            }}>
                {[
                    {
                        id: 'all' as const,
                        label: `📋 Todos os Templates (${templates.length})`,
                        activeBg: '#ecfdf5',
                        activeColor: '#059669',
                        activeBorder: '#a7f3d0'
                    },
                    {
                        id: 'paused' as const,
                        label: `⏸️ Pausados (${templates.filter(t => isPausedStatus(t.status)).length})`,
                        activeBg: '#fffbeb',
                        activeColor: '#b45309',
                        activeBorder: '#fcd34d'
                    },
                    {
                        id: 'deleted' as const,
                        label: `🗑️ Excluídos / Histórico (${recentAutoDeleted.length})`,
                        activeBg: '#fef2f2',
                        activeColor: '#dc2626',
                        activeBorder: '#fca5a5'
                    }
                ].map(tab => {
                    const isActive = subTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setSubTab(tab.id);
                                if (tab.id === 'paused') setFilterStatus('PAUSED_GROUP');
                                else if (tab.id === 'all' && filterStatus === 'PAUSED_GROUP') setFilterStatus('ALL');
                            }}
                            style={{
                                padding: '7px 14px',
                                borderRadius: '6px',
                                fontSize: '12.5px',
                                fontWeight: isActive ? 700 : 500,
                                border: `1px solid ${isActive ? tab.activeBorder : 'var(--border-subtle)'}`,
                                background: isActive ? tab.activeBg : '#f8fafc',
                                color: isActive ? tab.activeColor : 'var(--text-muted)',
                                cursor: 'pointer',
                                transition: 'all 120ms ease'
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>


            {/* Bulk Actions Toolbar */}
            {selectedKeys.size > 0 && (
                <div style={{
                    position: 'sticky',
                    top: '10px',
                    zIndex: 50,
                    background: '#fef2f2',
                    border: '1.5px solid #fca5a5',
                    borderRadius: '8px',
                    padding: '12px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    boxShadow: '0 8px 20px -4px rgba(220, 38, 38, 0.15)'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <CheckSquare size={17} color="#dc2626" />
                        <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#991b1b' }}>
                            {selectedKeys.size} {selectedKeys.size === 1 ? 'template selecionado' : 'templates selecionados'}
                        </span>
                        {selectedKeys.size < filteredTemplates.length && (
                            <button
                                type="button"
                                onClick={selectAllFiltered}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#b91c1c',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    textDecoration: 'underline',
                                    cursor: 'pointer'
                                }}
                            >
                                Selecionar todos os {filteredTemplates.length} filtrados
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setSelectedKeys(new Set())}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#64748b',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            Limpar seleção
                        </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            disabled={isDeleting || isCleaningPaused}
                            onClick={() => handleCleanPausedBulk()}
                            style={{
                                height: '34px',
                                padding: '0 14px',
                                borderRadius: '6px',
                                border: '1px solid #f59e0b',
                                background: '#fffbeb',
                                color: '#b45309',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: (isDeleting || isCleaningPaused) ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                            }}
                            title="Edita os templates removendo foto/vídeo, salva na Infobip e exclui em seguida"
                        >
                            <Sparkles size={14} />
                            {isCleaningPaused ? 'Limpando mídia...' : `Remover Mídia e Excluir (${selectedKeys.size})`}
                        </button>

                        <button
                            type="button"
                            disabled={isDeleting || isCleaningPaused}
                            onClick={() => setConfirmBulkModal(selectedTemplatesList)}
                            style={{
                                height: '34px',
                                padding: '0 16px',
                                borderRadius: '6px',
                                border: 'none',
                                background: '#dc2626',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: (isDeleting || isCleaningPaused) ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                boxShadow: '0 2px 6px rgba(220, 38, 38, 0.3)'
                            }}
                        >
                            <Trash2 size={14} />
                            Excluir em Massa ({selectedKeys.size})
                        </button>
                    </div>
                </div>
            )}

            {/* Banner: Monitor em Tempo Real (Pendentes de Análise + Excluídos Recentemente) */}
            {(lifecycleJobs.length > 0 || recentAutoDeleted.length > 0) && (
                <div style={{
                    background: '#fff7ed',
                    border: '1px solid #fed7aa',
                    borderRadius: '8px',
                    padding: '10px 16px'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 700, color: '#9a3412', flexWrap: 'wrap' }}>
                            <AlertTriangle size={15} color="#ea580c" />
                            <span>
                                Monitor Tempo Real: {lifecycleJobs.filter(j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING' || j.auto_delete_at).length} pendente(s) • {recentAutoDeleted.length} excluído(s) recentemente
                            </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsFloatingMonitorOpen(true);
                                    setIsFloatingMonitorMinimized(false);
                                }}
                                style={{
                                    background: '#ffffff',
                                    border: '1px solid #fdba74',
                                    borderRadius: '6px',
                                    padding: '3px 10px',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    color: '#9a3412',
                                    cursor: 'pointer'
                                }}
                            >
                                Abrir Janelinha Flutuante
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowAutoDeletedLog(prev => !prev)}
                                style={{
                                    background: '#ffedd5',
                                    border: '1px solid #fdba74',
                                    borderRadius: '6px',
                                    padding: '3px 10px',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    color: '#9a3412',
                                    cursor: 'pointer'
                                }}
                            >
                                {showAutoDeletedLog ? 'Ocultar log' : 'Ver log em tempo real'}
                            </button>
                        </div>
                    </div>
                    {showAutoDeletedLog && (
                        <div style={{
                            marginTop: '10px',
                            maxHeight: '190px',
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            borderTop: '1px solid #fed7aa',
                            paddingTop: '8px',
                            fontSize: '12px'
                        }}>
                            {lifecycleJobs
                                .filter(j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING' || j.auto_delete_at || j.error_message)
                                .map(job => (
                                    <div key={`active_${job.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: '#fffbeb', padding: '5px 8px', borderRadius: '6px', border: '1px solid #fde68a', color: '#92400e' }}>
                                        <span>
                                            <strong>⏳ {job.template_name}</strong>
                                            {job.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' && ` — Mídia removida • Aguardando ficar Ativo para excluir (Status Infobip: ${job.last_infobip_status || 'PENDING'})`}
                                            {job.reason === 'CONVERTED_TO_MARKETING' && ` — 🚨 Virou MARKETING • Exclusão agendada (${job.last_infobip_status || ''})`}
                                            {job.reason !== 'PENDING_DELETE_AFTER_MEDIA_STRIP' && job.reason !== 'CONVERTED_TO_MARKETING' && job.auto_delete_at && ' — ⏱️ Auto-exclusão programada'}
                                            {job.error_message && ` — ⚠️ ${job.error_message}`}
                                        </span>
                                        <span style={{ fontSize: '11px', color: '#b45309', whiteSpace: 'nowrap' }}>
                                            {job.last_checked_at ? `Verificado ${new Date(job.last_checked_at).toLocaleTimeString('pt-BR')}` : 'Na fila'}
                                        </span>
                                    </div>
                                ))}
                            {recentAutoDeleted.map(item => (
                                <div key={`done_${item.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: '#f0fdf4', padding: '5px 8px', borderRadius: '6px', border: '1px solid #bbf7d0', color: '#166534' }}>
                                    <span>
                                        <strong>✅ {item.template_name}</strong>
                                        {item.reason === 'AUTO_DELETED_AFTER_MEDIA_STRIP' && ` — Mídia removida + análise concluída (excluído automaticamente${item.last_infobip_status ? ` • ${item.last_infobip_status}` : ''})`}
                                        {item.reason === 'AUTO_DELETED_MARKETING' && ' — 🚨 Virou MARKETING (excluído automaticamente)'}
                                        {item.reason?.startsWith('AUTO_PAUSED_') && ` — ⏸️ Pausado (${item.reason.replace('AUTO_PAUSED_', '')})`}
                                        {item.reason === 'AUTO_DELETE_1H' && ' — ⏱️ Auto-exclusão (1h)'}
                                        {item.reason?.startsWith('MANUAL_') && ' — Excluído manualmente'}
                                    </span>
                                    <span style={{ fontSize: '11px', color: '#15803d', whiteSpace: 'nowrap' }}>
                                        {item.completed_at ? new Date(item.completed_at).toLocaleString('pt-BR') : ''}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Template Render: Cards or Table */}
            {isLoading && templates.length === 0 ? (
                <div className="glass-panel" style={{ padding: '60px', textAlign: 'center' }}>
                    <RefreshCw size={36} className="spin-animation" style={{ color: 'var(--primary-color)', margin: '0 auto 16px auto' }} />
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>Buscando templates recentes na Infobip...</h3>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        Carregando templates criados ou alterados a partir de 21/09/2026.
                    </p>
                </div>
            ) : filteredTemplates.length === 0 ? (
                <div className="glass-panel" style={{ padding: '50px', textAlign: 'center' }}>
                    <MessageSquare size={36} style={{ color: 'var(--text-dim)', margin: '0 auto 12px auto' }} />
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>Nenhum template encontrado com esses filtros</h3>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                        Tente ajustar a busca ou clique para ver o histórico de outros períodos.
                    </p>
                    <button className="btn-secondary" onClick={clearFilters}>
                        Limpar Filtros
                    </button>
                </div>
            ) : viewMode === 'cards' ? (
                /* WHATSAPP CHAT CARDS VIEW */
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '18px' }}>
                    {paginatedTemplates.map((t) => {
                        const tKey = getTemplateKey(t);
                        const isSelected = selectedKeys.has(tKey);
                        const isDeletingThis = deletingKey === tKey;
                        const isApproved = t.status === 'APPROVED';
                        const isPending = t.status === 'PENDING';
                        const isRejected = t.status === 'REJECTED' || t.status === 'DISABLED' || t.status === 'PAUSED';
                        const headerFormat = t.structure?.header?.format || null;
                        const buttons = t.structure?.buttons || [];

                        return (
                            <div
                                key={tKey}
                                className="glass-panel"
                                style={{
                                    padding: '0',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    borderRadius: '8px',
                                    overflow: 'hidden',
                                    border: `1.5px solid ${isSelected ? '#dc2626' : 'var(--border-subtle)'}`,
                                    background: '#ffffff',
                                    transition: 'border-color 120ms ease',
                                    opacity: isDeletingThis ? 0.5 : 1
                                }}
                            >
                                {/* Top Header Info */}
                                <div style={{
                                    padding: '10px 14px',
                                    background: isSelected ? '#fef2f2' : '#f8fafc',
                                    borderBottom: '1px solid var(--border-subtle)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '8px'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0 }}>
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleSelectTemplate(t)}
                                            style={{ marginTop: '3px', cursor: 'pointer', accentColor: '#dc2626', width: '15px', height: '15px', flexShrink: 0 }}
                                            title="Selecionar template para exclusão em massa"
                                        />
                                        <div style={{ minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px', flexWrap: 'wrap' }}>
                                            <span className="badge" style={{ fontSize: '11px', height: '20px', padding: '0 6px' }}>
                                                {t.category}
                                            </span>
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                                                {t.language}
                                            </span>
                                            {(t._senderFormatted || t._sender) && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleSearchSender(t._senderFormatted || t._sender);
                                                    }}
                                                    style={{
                                                        background: '#f0fdf4',
                                                        color: '#166534',
                                                        border: '1px solid #bbf7d0',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px',
                                                        fontWeight: 500,
                                                        fontSize: '11px',
                                                        cursor: 'pointer',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '3px'
                                                    }}
                                                    title="Filtrar por este remetente"
                                                >
                                                    <Smartphone size={10} />
                                                    {t._senderFormatted || t._sender}
                                                </button>
                                            )}
                                        </div>
                                        <h4
                                            style={{
                                                fontSize: '13px',
                                                fontWeight: 600,
                                                color: 'var(--text-main)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                margin: 0
                                            }}
                                        >
                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '190px' }} title={t.name}>
                                                {t.name}
                                            </span>
                                            <button
                                                onClick={() => handleCopy(t.name, `name_${t.id || t.name}`, 'Nome')}
                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: '2px' }}
                                                title="Copiar nome do template"
                                            >
                                                {copiedId === `name_${t.id || t.name}` ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                                            </button>
                                        </h4>
                                    </div>
                                    </div>

                                    {/* Status Badge + Auto-delete countdown */}
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                                        {isApproved && (
                                            <span className="badge badge-approved" style={{ height: '20px', padding: '0 6px', fontSize: '11px' }}>
                                                <CheckCircle2 size={11} />
                                                Aprovado
                                            </span>
                                        )}
                                        {isPending && (
                                            <span className="badge badge-pending" style={{ height: '20px', padding: '0 6px', fontSize: '11px' }}>
                                                <Clock size={11} />
                                                Pendente
                                            </span>
                                        )}
                                        {isRejected && (
                                            <span className="badge badge-rejected" style={{ height: '20px', padding: '0 6px', fontSize: '11px' }}>
                                                <AlertTriangle size={11} />
                                                {t.status}
                                            </span>
                                        )}
                                        {!isApproved && !isPending && !isRejected && (
                                            <span className="badge" style={{ height: '20px', padding: '0 6px', fontSize: '11px' }}>
                                                {t.status}
                                            </span>
                                        )}
                                        {(() => {
                                            const job = lifecycleByTemplateName.get(t.name);
                                            const isMarketingFlag = String(t.category || '').toUpperCase() === 'MARKETING' || job?.reason === 'CONVERTED_TO_MARKETING';
                                            const cd = formatCountdown(job?.auto_delete_at);
                                            return (
                                                <>
                                                    {isMarketingFlag && (
                                                        <span style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '3px',
                                                            fontSize: '10px',
                                                            fontWeight: 700,
                                                            color: '#991b1b',
                                                            background: '#fee2e2',
                                                            border: '1px solid #fca5a5',
                                                            padding: '1px 5px',
                                                            borderRadius: '4px'
                                                        }}>
                                                            🚨 Virou MARKETING • Será excluído
                                                        </span>
                                                    )}
                                                    {cd && (
                                                        <span style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '3px',
                                                            fontSize: '10px',
                                                            fontWeight: 700,
                                                            color: '#dc2626',
                                                            background: '#fef2f2',
                                                            border: '1px solid #fecaca',
                                                            padding: '1px 5px',
                                                            borderRadius: '4px'
                                                        }}>
                                                            <Clock size={9} /> {cd}
                                                        </span>
                                                    )}
                                                </>
                                            );
                                        })()}
                                    </div>
                                </div>

                                {/* WhatsApp Chat Mockup Body */}
                                <div style={{
                                    padding: '12px',
                                    flex: 1,
                                    background: '#f8fafc',
                                    borderBottom: '1px solid var(--border-subtle)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'center'
                                }}>
                                    {/* Chat Bubble */}
                                    <div style={{
                                        background: '#ffffff',
                                        borderRadius: '6px',
                                        border: '1px solid #e2e8f0',
                                        padding: '10px 12px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '8px',
                                        position: 'relative'
                                    }}>
                                        {/* Header placeholder if media */}
                                        {headerFormat && headerFormat !== 'TEXT' && (
                                            <div style={{
                                                background: '#f8fafc',
                                                border: '1px dashed #cbd5e1',
                                                borderRadius: '4px',
                                                padding: '10px',
                                                textAlign: 'center',
                                                color: 'var(--text-muted)',
                                                fontSize: '11.5px',
                                                fontWeight: 500,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '6px'
                                            }}>
                                                <Smartphone size={13} color="var(--primary-color)" />
                                                <span>Mídia ({headerFormat})</span>
                                            </div>
                                        )}

                                        {/* Message Body */}
                                        <div style={{
                                            fontSize: '13px',
                                            lineHeight: 1.5,
                                            color: 'var(--text-main)',
                                            whiteSpace: 'pre-wrap',
                                            wordBreak: 'break-word'
                                        }}>
                                            {renderFormattedBodyText(t.structure?.body?.text || '')}
                                        </div>

                                        {/* Footer text */}
                                        {t.structure?.footer?.text && (
                                            <div style={{ fontSize: '11.5px', color: 'var(--text-dim)', fontStyle: 'italic' }}>
                                                {t.structure.footer.text}
                                            </div>
                                        )}

                                        {/* Timestamp in bubble */}
                                        <div style={{ textAlign: 'right', fontSize: '11px', color: 'var(--text-dim)' }}>
                                            {t.lastUpdatedAt ? new Date(t.lastUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '12:00'}
                                        </div>

                                        {/* Buttons */}
                                        {buttons.length > 0 && (
                                            <div style={{
                                                borderTop: '1px solid #f1f5f9',
                                                paddingTop: '6px',
                                                marginTop: '2px',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '4px'
                                            }}>
                                                {buttons.map((btn, bIdx) => (
                                                    <div
                                                        key={bIdx}
                                                        style={{
                                                            background: '#f8fafc',
                                                            border: '1px solid #e2e8f0',
                                                            borderRadius: '4px',
                                                            padding: '5px 8px',
                                                            textAlign: 'center',
                                                            fontSize: '12px',
                                                            fontWeight: 500,
                                                            color: '#0284c7',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            gap: '4px'
                                                        }}
                                                    >
                                                        <ExternalLink size={11} />
                                                        <span>{btn.text}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Card Footer & Action Buttons */}
                                <div style={{
                                    padding: '10px 14px',
                                    background: '#ffffff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '8px'
                                }}>
                                    <div style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                                        <div>{t.businessName || t._account || 'BM do Luiz'}</div>
                                        {(t._senderFormatted || t._sender) && (
                                            <div style={{ color: '#166534', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '3px', marginTop: '1px' }}>
                                                <Smartphone size={10} />
                                                <span>{t._senderFormatted || t._sender}</span>
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', gap: '6px' }}>
                                        {onSelectTemplateForDispatch && isApproved && (
                                            <button
                                                onClick={() => onSelectTemplateForDispatch(t.name)}
                                                className="btn-primary"
                                                style={{ height: '30px', padding: '0 10px', fontSize: '12px' }}
                                                title="Usar este template no Multi-Remetente"
                                            >
                                                Usar no Disparo
                                            </button>
                                        )}
                                        <button
                                            onClick={() => setSelectedTemplateForModal(t)}
                                            className="btn-secondary"
                                            style={{ height: '30px', padding: '0 8px', fontSize: '12px' }}
                                            title="Ver Detalhes do Template"
                                        >
                                            <Eye size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isDeletingThis}
                                            onClick={() => handleDeleteSingle(t)}
                                            style={{
                                                height: '30px',
                                                padding: '0 8px',
                                                fontSize: '12px',
                                                borderRadius: '6px',
                                                border: '1px solid #fecaca',
                                                background: '#fef2f2',
                                                color: '#dc2626',
                                                cursor: isDeletingThis ? 'not-allowed' : 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center'
                                            }}
                                            title="Excluir Template na Infobip/Meta"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                /* DETAILED TABLE VIEW */
                <div className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                            <thead>
                                <tr style={{ background: '#f8fafc', borderBottom: '1px solid var(--border-subtle)' }}>
                                    <th style={{ padding: '14px 12px', width: '36px' }}>
                                        <input
                                            type="checkbox"
                                            checked={isAllPageSelected}
                                            onChange={toggleSelectPage}
                                            style={{ cursor: 'pointer', accentColor: '#dc2626' }}
                                            title="Selecionar página atual"
                                        />
                                    </th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Nome do Template</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Status</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Categoria</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Conta/BM</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Conteúdo da Mensagem</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)' }}>Atualizado Em</th>
                                    <th style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-muted)', textAlign: 'right' }}>Ações</th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedTemplates.map((t, idx) => {
                                    const tKey = getTemplateKey(t);
                                    const isSelected = selectedKeys.has(tKey);
                                    const isDeletingThis = deletingKey === tKey;
                                    const lifeJob = lifecycleByTemplateName.get(t.name);
                                    const countdown = formatCountdown(lifeJob?.auto_delete_at);
                                    const isRowPaused = isPausedStatus(t.status);
                                    const isRowMarketing = String(t.category || '').toUpperCase() === 'MARKETING' || lifeJob?.reason === 'CONVERTED_TO_MARKETING';
                                    return (
                                        <tr
                                            key={tKey || idx}
                                            style={{
                                                borderBottom: '1px solid #f1f5f9',
                                                background: isSelected ? '#fef2f2' : (idx % 2 === 0 ? '#ffffff' : '#fafafa'),
                                                opacity: isDeletingThis ? 0.5 : 1
                                            }}
                                        >
                                            <td style={{ padding: '8px 12px' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => toggleSelectTemplate(t)}
                                                    style={{ cursor: 'pointer', accentColor: '#dc2626' }}
                                                />
                                            </td>
                                            {/* Nome */}
                                            <td style={{ padding: '8px 12px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <span>{t.name}</span>
                                                    <button
                                                        onClick={() => handleCopy(t.name, `tbl_${t.name}`, 'Nome')}
                                                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)' }}
                                                    >
                                                        {copiedId === `tbl_${t.name}` ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                                                    </button>
                                                </div>
                                            </td>

                                            {/* Status */}
                                            <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                                                {t.status === 'APPROVED' ? (
                                                    <span className="badge" style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0' }}>
                                                        Aprovado
                                                    </span>
                                                ) : t.status === 'PENDING' ? (
                                                    <span className="badge" style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }}>
                                                        Pendente
                                                    </span>
                                                ) : isRowPaused ? (
                                                    <span className="badge" style={{ background: '#fffbeb', color: '#d97706', border: '1px solid #fcd34d' }}>
                                                        ⏸️ {t.status}
                                                    </span>
                                                ) : (
                                                    <span className="badge" style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }}>
                                                        {t.status === 'REJECTED' ? 'Rejeitado' : t.status}
                                                    </span>
                                                )}
                                                {lifeJob?.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' && (
                                                    <div style={{
                                                        marginTop: '4px',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        fontSize: '10.5px',
                                                        fontWeight: 700,
                                                        color: '#92400e',
                                                        background: '#fef3c7',
                                                        border: '1px solid #fcd34d',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px'
                                                    }}>
                                                        ⏳ Mídia removida • Exclui após análise (1-5 min)
                                                    </div>
                                                )}
                                                {isRowMarketing && (
                                                    <div style={{
                                                        marginTop: '4px',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        fontSize: '10.5px',
                                                        fontWeight: 700,
                                                        color: '#991b1b',
                                                        background: '#fee2e2',
                                                        border: '1px solid #fca5a5',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px'
                                                    }}>
                                                        🚨 Virou MARKETING • Será excluído
                                                    </div>
                                                )}
                                                {countdown && (
                                                    <div style={{
                                                        marginTop: '4px',
                                                        marginLeft: isRowMarketing ? '4px' : 0,
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        fontSize: '10.5px',
                                                        fontWeight: 700,
                                                        color: '#dc2626',
                                                        background: '#fef2f2',
                                                        border: '1px solid #fecaca',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px'
                                                    }}>
                                                        <Clock size={10} />
                                                        <span>{countdown}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCancelAutoDelete(t)}
                                                            style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: '0 2px', fontWeight: 800 }}
                                                            title="Cancelar auto-exclusão"
                                                        >
                                                            ✕
                                                        </button>
                                                    </div>
                                                )}
                                            </td>

                                            {/* Categoria */}
                                            <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                                                <span style={{
                                                    background: '#f1f5f9',
                                                    color: 'var(--text-muted)',
                                                    padding: '2px 7px',
                                                    borderRadius: '6px',
                                                    fontWeight: 700,
                                                    fontSize: '0.72rem'
                                                }}>
                                                    {t.category}
                                                </span>
                                            </td>

                                            {/* Conta & Remetente */}
                                            <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: 'var(--text-main)' }}>
                                                <div>{t.businessName || t._account || 'BM do Luiz'}</div>
                                                {(t._senderFormatted || t._sender) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSearchSender(t._senderFormatted || t._sender)}
                                                        style={{
                                                            fontSize: '0.72rem',
                                                            color: '#15803d',
                                                            background: '#dcfce7',
                                                            border: '1px solid #bbf7d0',
                                                            padding: '1px 6px',
                                                            borderRadius: '4px',
                                                            fontWeight: 700,
                                                            cursor: 'pointer',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '3px',
                                                            marginTop: '3px'
                                                        }}
                                                        title="Filtrar por este remetente"
                                                    >
                                                        <Smartphone size={10} />
                                                        {t._senderFormatted || t._sender}
                                                    </button>
                                                )}
                                            </td>

                                            {/* Mensagem */}
                                            <td style={{ padding: '12px 16px', maxWidth: '280px' }}>
                                                <span style={{
                                                    display: '-webkit-box',
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: 'vertical',
                                                    overflow: 'hidden',
                                                    fontSize: '0.78rem',
                                                    color: 'var(--text-muted)'
                                                }}>
                                                    {t.structure?.body?.text || '-'}
                                                </span>
                                            </td>

                                            {/* Data */}
                                            <td style={{ padding: '12px 16px', whiteSpace: 'nowrap', color: 'var(--text-dim)', fontSize: '0.76rem' }}>
                                                {t.lastUpdatedAt ? new Date(t.lastUpdatedAt).toLocaleString('pt-BR') : '-'}
                                            </td>

                                            {/* Ações */}
                                            <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                                <div style={{ display: 'inline-flex', gap: '6px' }}>
                                                    {onSelectTemplateForDispatch && t.status === 'APPROVED' && (
                                                        <button
                                                            onClick={() => onSelectTemplateForDispatch(t.name)}
                                                            className="btn-primary"
                                                            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                                                        >
                                                            Usar
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => setSelectedTemplateForModal(t)}
                                                        className="btn-secondary"
                                                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                                                    >
                                                        Detalhes
                                                    </button>
                                                    {isRowPaused && (
                                                        <button
                                                            type="button"
                                                            disabled={isCleaningPaused}
                                                            onClick={() => handleCleanPausedBulk([t])}
                                                            style={{
                                                                padding: '4px 8px',
                                                                fontSize: '0.72rem',
                                                                borderRadius: '6px',
                                                                border: '1px solid #fcd34d',
                                                                background: '#fffbeb',
                                                                color: '#b45309',
                                                                fontWeight: 600,
                                                                cursor: isCleaningPaused ? 'not-allowed' : 'pointer',
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '4px'
                                                            }}
                                                            title="Remover mídia, salvar e excluir template pausado"
                                                        >
                                                            <Sparkles size={12} />
                                                            Limpar + Excluir
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        disabled={isDeletingThis}
                                                        onClick={() => handleDeleteSingle(t)}
                                                        style={{
                                                            padding: '4px 8px',
                                                            fontSize: '0.72rem',
                                                            borderRadius: '6px',
                                                            border: '1px solid #fecaca',
                                                            background: '#fef2f2',
                                                            color: '#dc2626',
                                                            cursor: isDeletingThis ? 'not-allowed' : 'pointer',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px'
                                                        }}
                                                        title="Excluir Template"
                                                    >
                                                        <Trash2 size={12} />
                                                        Excluir
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Pagination Bar */}
            {filteredTemplates.length > 0 && (
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '12px 18px',
                    background: '#ffffff',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px'
                }}>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                        Exibindo <strong>{(safeCurrentPage - 1) * pageSize + 1}</strong> a <strong>{Math.min(safeCurrentPage * pageSize, filteredTemplates.length)}</strong> de <strong>{filteredTemplates.length}</strong> templates
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                            type="button"
                            disabled={safeCurrentPage === 1}
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                            className="btn-secondary"
                            style={{ height: '30px', padding: '0 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                            <ChevronLeft size={14} /> Anterior
                        </button>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', padding: '0 6px' }}>
                            Página {safeCurrentPage} de {totalPages}
                        </span>
                        <button
                            type="button"
                            disabled={safeCurrentPage === totalPages}
                            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                            className="btn-secondary"
                            style={{ height: '30px', padding: '0 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                            Próxima <ChevronRight size={14} />
                        </button>
                    </div>

                    <select
                        value={pageSize}
                        onChange={(e) => setPageSize(Number(e.target.value))}
                        style={{
                            height: '30px',
                            padding: '0 8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '12px',
                            background: '#ffffff'
                        }}
                    >
                        <option value={24}>24 por página</option>
                        <option value={48}>48 por página</option>
                        <option value={96}>96 por página</option>
                    </select>
                </div>
            )}

            {/* Modal: Confirm Bulk Delete */}
            {confirmBulkModal && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.7)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 10000,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px'
                }}>
                    <div style={{
                        background: '#ffffff',
                        borderRadius: '14px',
                        width: '100%',
                        maxWidth: '480px',
                        padding: '24px',
                        boxShadow: 'var(--shadow-float)'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', color: '#dc2626' }}>
                            <AlertTriangle size={22} />
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                                Confirmar Exclusão em Massa
                            </h3>
                        </div>
                        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '12px' }}>
                            Você está prestes a excluir permanentemente <strong>{confirmBulkModal.length}</strong> template(s) da sua conta Infobip/Meta. Esta ação não pode ser desfeita.
                        </p>
                        <div style={{
                            maxHeight: '160px',
                            overflowY: 'auto',
                            background: '#f8fafc',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '8px',
                            padding: '10px 12px',
                            marginBottom: '18px',
                            fontSize: '0.78rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px'
                        }}>
                            {confirmBulkModal.slice(0, 30).map((t, idx) => (
                                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-main)' }}>
                                    <span style={{ fontWeight: 600 }}>{t.name}</span>
                                    <span style={{ color: 'var(--text-dim)' }}>{t.status}</span>
                                </div>
                            ))}
                            {confirmBulkModal.length > 30 && (
                                <div style={{ color: 'var(--text-dim)', fontStyle: 'italic', marginTop: '4px' }}>
                                    ... e mais {confirmBulkModal.length - 30} template(s).
                                </div>
                            )}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmBulkModal(null)}
                                className="btn-secondary"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={handleExecuteBulkDelete}
                                style={{
                                    padding: '8px 16px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#dc2626',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    fontSize: '0.84rem',
                                    cursor: isDeleting ? 'not-allowed' : 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                }}
                            >
                                <Trash2 size={14} />
                                {isDeleting ? 'Excluindo...' : `Sim, Excluir ${confirmBulkModal.length}`}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Template Structure Inspection */}
            {selectedTemplateForModal && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(15, 23, 42, 0.65)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 9999,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px'
                }}>
                    <div style={{
                        background: '#ffffff',
                        borderRadius: '16px',
                        width: '100%',
                        maxWidth: '600px',
                        maxHeight: '90vh',
                        overflowY: 'auto',
                        padding: '24px',
                        boxShadow: 'var(--shadow-float)'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <div>
                                <h3 style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--text-main)' }}>
                                    {selectedTemplateForModal.name}
                                </h3>
                                <span style={{ fontSize: '0.76rem', color: 'var(--text-dim)' }}>
                                    ID: {selectedTemplateForModal.id || 'N/A'} • {selectedTemplateForModal.language}
                                </span>
                            </div>
                            <button
                                onClick={() => setSelectedTemplateForModal(null)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            <div style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', display: 'block', fontWeight: 700 }}>
                                    CONTEÚDO DA MENSAGEM
                                </span>
                                <p style={{ fontSize: '0.86rem', color: 'var(--text-main)', whiteSpace: 'pre-wrap', marginTop: '6px', lineHeight: 1.5 }}>
                                    {selectedTemplateForModal.structure?.body?.text}
                                </p>
                            </div>

                            {selectedTemplateForModal.structure?.body?.examples && (
                                <div style={{ background: '#ecfdf5', padding: '12px 14px', borderRadius: '10px', border: '1px solid #a7f3d0' }}>
                                    <span style={{ fontSize: '0.72rem', color: '#047857', display: 'block', fontWeight: 700 }}>
                                        {'EXEMPLOS DE VARIÁVEIS ({{1}}, {{2}}...)'}
                                    </span>
                                    <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        {selectedTemplateForModal.structure.body.examples.map((ex: string, eIdx: number) => (
                                            <div key={eIdx} style={{ fontSize: '0.78rem', color: '#065f46' }}>
                                                <strong>{`{{${eIdx + 1}}}`}:</strong> {ex}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {selectedTemplateForModal.structure?.buttons && selectedTemplateForModal.structure.buttons.length > 0 && (
                                <div style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', display: 'block', fontWeight: 700 }}>
                                        BOTÕES CONFIGURADOS
                                    </span>
                                    <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                        {selectedTemplateForModal.structure.buttons.map((b, idx) => (
                                            <div key={idx} style={{ fontSize: '0.8rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <ExternalLink size={13} color="var(--primary-color)" />
                                                <strong>{b.text}:</strong> {b.url || b.type}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                                <button
                                    type="button"
                                    onClick={() => handleDeleteSingle(selectedTemplateForModal)}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: '6px',
                                        border: '1px solid #fecaca',
                                        background: '#fef2f2',
                                        color: '#dc2626',
                                        fontWeight: 600,
                                        fontSize: '0.82rem',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px'
                                    }}
                                >
                                    <Trash2 size={14} />
                                    Excluir Template
                                </button>
                                <div style={{ display: 'flex', gap: '10px' }}>
                                    <button
                                        onClick={() => handleCopy(selectedTemplateForModal.structure?.body?.text || '', 'modal_txt', 'Texto da Mensagem')}
                                        className="btn-secondary"
                                    >
                                        Copiar Texto
                                    </button>
                                    {onSelectTemplateForDispatch && selectedTemplateForModal.status === 'APPROVED' && (
                                        <button
                                            onClick={() => {
                                                onSelectTemplateForDispatch(selectedTemplateForModal.name);
                                                setSelectedTemplateForModal(null);
                                            }}
                                            className="btn-primary"
                                        >
                                            Usar no Disparo
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
                </>
            )}

            {/* Janelinha Flutuante: Monitor em Tempo Real (Pendentes vs Excluídos) */}
            {isFloatingMonitorOpen && (
                <div style={{
                    position: 'fixed',
                    right: '20px',
                    bottom: '20px',
                    width: isFloatingMonitorMinimized ? '300px' : '420px',
                    maxWidth: 'calc(100vw - 32px)',
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '12px',
                    boxShadow: '0 20px 35px -10px rgba(15, 23, 42, 0.25)',
                    zIndex: 1100,
                    overflow: 'hidden'
                }}>
                    <div style={{
                        padding: '10px 14px',
                        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 700 }}>
                            <Clock size={14} color="#38bdf8" />
                            <span>
                                Monitor Templates ({lifecycleJobs.filter(j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING' || j.auto_delete_at).length} pend. / {recentAutoDeleted.length} excl.)
                            </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <button
                                type="button"
                                onClick={() => setIsFloatingMonitorMinimized(prev => !prev)}
                                style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', borderRadius: '5px', padding: '2px 7px', fontSize: '11px', cursor: 'pointer' }}
                            >
                                {isFloatingMonitorMinimized ? 'Expandir' : 'Minimizar'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsFloatingMonitorOpen(false)}
                                style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', borderRadius: '5px', padding: '2px 6px', fontSize: '11px', cursor: 'pointer' }}
                            >
                                ✕
                            </button>
                        </div>
                    </div>

                    {!isFloatingMonitorMinimized && (
                        <div style={{ maxHeight: '300px', overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11.5px' }}>
                            {lifecycleJobs
                                .filter(j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING' || j.auto_delete_at || j.error_message)
                                .map(job => (
                                    <div key={`flt_act_${job.id}`} style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '7px', padding: '7px 9px', color: '#92400e' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontWeight: 700 }}>
                                            <span>⏳ {job.template_name}</span>
                                            <span>{job.last_infobip_status || 'PENDING'}</span>
                                        </div>
                                        <div style={{ fontSize: '11px', marginTop: '2px' }}>
                                            {job.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP'
                                                ? 'Mídia removida — aguardando ficar Ativo para excluir (1-5 min)'
                                                : job.reason === 'CONVERTED_TO_MARKETING'
                                                    ? 'Virou MARKETING — exclusão automática agendada'
                                                    : 'Auto-exclusão agendada'}
                                        </div>
                                        {job.error_message && (
                                            <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '2px' }}>
                                                ⚠️ {job.error_message}
                                            </div>
                                        )}
                                    </div>
                                ))}

                            {recentAutoDeleted.slice(0, 12).map(item => (
                                <div key={`flt_done_${item.id}`} style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '7px', padding: '7px 9px', color: '#166534' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', fontWeight: 700 }}>
                                        <span>✅ {item.template_name}</span>
                                        <span style={{ fontWeight: 500, fontSize: '10.5px' }}>
                                            {item.completed_at ? new Date(item.completed_at).toLocaleTimeString('pt-BR') : ''}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: '11px', marginTop: '2px' }}>
                                        {item.reason === 'AUTO_DELETED_AFTER_MEDIA_STRIP'
                                            ? 'Excluído após remoção de mídia e análise'
                                            : item.reason === 'AUTO_DELETED_MARKETING'
                                                ? 'Excluído automaticamente (MARKETING)'
                                                : item.reason?.startsWith('AUTO_PAUSED_')
                                                    ? `Excluído (${item.reason.replace('AUTO_PAUSED_', '')})`
                                                    : 'Excluído com sucesso'}
                                    </div>
                                </div>
                            ))}

                            {lifecycleJobs.filter(j => j.reason === 'PENDING_DELETE_AFTER_MEDIA_STRIP' || j.reason === 'CONVERTED_TO_MARKETING' || j.auto_delete_at).length === 0 && recentAutoDeleted.length === 0 && (
                                <div style={{ textAlign: 'center', padding: '14px', color: '#64748b' }}>
                                    Nenhum template pendente ou excluído recentemente.
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
export default TemplateGallery;
