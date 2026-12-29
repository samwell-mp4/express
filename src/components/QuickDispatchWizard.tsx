import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Zap,
    Check,
    ChevronRight,
    ChevronLeft,
    Upload,
    FileSpreadsheet,
    Clock,
    Search,
    Image as ImageIcon,
    Video,
    FileText,
    Send,
    RefreshCw,
    AlertTriangle,
    CheckCircle2,
    Plus,
    Trash2,
    Download,
    Eye,
    Sparkles,
    Layers,
    ShieldCheck,
    X,
    Link as LinkIcon
} from 'lucide-react';
import { InfobipAccountTemplate, InfobipActiveSender, ParsedContact, ClientSubmission, SavedMediaItem } from '../types';
import { templateService } from '../services/templateService';
import { api, getStoredAuthToken } from '../services/api';
import { excelService } from '../services/excelService';
import { mediaStorage } from '../services/mediaStorage';
import { clientSubmissionStorage } from '../services/clientSubmissionStorage';

interface TemplateContentConfig {
    variables: string[];
    mediaUrl: string;
    buttonUrlParam: string;
}

interface TestSendResult {
    templateName: string;
    sender: string;
    status: 'IDLE' | 'SENDING' | 'SENT' | 'DELIVERED' | 'FAILED';
    messageIds: string[];
    receivedAt?: string;
    sentAt?: string;
    error?: string;
}

interface QuickDispatchProps {
    onNavigateToMonitor?: () => void;
}

const STEPS = [
    { id: 1, label: 'Conta' },
    { id: 2, label: 'Lista' },
    { id: 3, label: 'Validade' },
    { id: 4, label: 'Distribuição' },
    { id: 5, label: 'Conteúdo dos templates' },
    { id: 6, label: 'Teste' },
    { id: 7, label: 'Revisão e envio' }
];

function extractVarCount(t: InfobipAccountTemplate): number {
    const bodyText = String(t.structure?.body?.text || '');
    const matches = bodyText.match(/\{\{\d+\}\}/g);
    if (!matches) return 0;
    const nums = matches.map(m => parseInt(m.replace(/\D/g, ''), 10)).filter(n => n > 0);
    return nums.length > 0 ? Math.max(...nums) : 0;
}

function getHeaderType(t: InfobipAccountTemplate): 'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'TEXT' | 'NONE' {
    const fmt = String(t.structure?.header?.format || '').toUpperCase();
    if (fmt === 'VIDEO' || fmt === 'IMAGE' || fmt === 'DOCUMENT' || fmt === 'TEXT') return fmt;
    return 'NONE';
}

function formatPhoneBR(raw?: string): string {
    const d = String(raw || '').replace(/\D/g, '');
    if (d.length === 13 && d.startsWith('55')) {
        return `+55 ${d.slice(2, 4)} ${d.slice(4, 9)}-${d.slice(9)}`;
    }
    if (d.length === 12 && d.startsWith('55')) {
        return `+55 ${d.slice(2, 4)} ${d.slice(4, 8)}-${d.slice(8)}`;
    }
    return d ? `+${d}` : 'Sem número';
}

function getContactPhone(contact?: ParsedContact): string {
    if (!contact) return '';
    return String(contact.telefone || (contact as any).phone || '').trim();
}

function getContactName(contact?: ParsedContact): string {
    if (!contact) return '';
    return String(contact.nome || (contact as any).name || '').trim();
}

function interpolateTemplateVar(pattern: string, contact?: ParsedContact): string {
    if (!pattern) return '';
    if (!contact) return pattern;
    return pattern.replace(/\{([^}]+)\}/g, (full, colName) => {
        const key = String(colName || '').trim();
        const lower = key.toLowerCase();
        if (lower === 'nome' || lower === 'name' || lower === 'nome_lead') {
            return getContactName(contact) || contact[key] || full;
        }
        if (lower === 'telefone' || lower === 'phone' || lower === 'numero' || lower === 'whatsapp') {
            return getContactPhone(contact) || contact[key] || full;
        }
        if (contact[key] !== undefined && contact[key] !== '') return String(contact[key]);
        const foundKey = Object.keys(contact).find(k => k.toLowerCase() === lower);
        if (foundKey && contact[foundKey] !== undefined && contact[foundKey] !== '') return String(contact[foundKey]);
        return '';
    });
}

function renderPreviewBody(t: InfobipAccountTemplate, vars: string[], sampleContact?: ParsedContact): string {
    let text = String(t.structure?.body?.text || '');
    const count = extractVarCount(t);
    for (let i = 1; i <= count; i++) {
        const val = interpolateTemplateVar(vars[i - 1] || '', sampleContact) || `{{${i}}}`;
        text = text.replace(new RegExp(`\\{\\{${i}\\}\\}`, 'g'), val);
    }
    return text;
}

export const QuickDispatchWizard: React.FC<QuickDispatchProps> = ({ onNavigateToMonitor }) => {
    // Saved drafts & client submissions
    const [dispatchId, setDispatchId] = useState<number | null>(null);
    const [dispatchTitle, setDispatchTitle] = useState<string>(`Disparo Rápido ${new Date().toLocaleDateString('pt-BR')}`);
    const [lifecycleStage, setLifecycleStage] = useState<'RECEBIDO' | 'CONFIGURANDO' | 'DISPARANDO' | 'REALIZADO'>('CONFIGURANDO');
    const [currentStep, setCurrentStep] = useState<number>(1);
    const [maxUnlockedStep, setMaxUnlockedStep] = useState<number>(1);
    const [isSavingStep, setIsSavingStep] = useState<boolean>(false);
    const [savedIndicator, setSavedIndicator] = useState<string>('Salvo');
    const [toast, setToast] = useState<string | null>(null);

    // Client submissions import (optional top card matching screenshots)
    const [submissions, setSubmissions] = useState<ClientSubmission[]>([]);
    const [selectedSubmission, setSelectedSubmission] = useState<ClientSubmission | null>(null);
    const [showContactsModal, setShowContactsModal] = useState<boolean>(false);

    // Step 1: Account
    const [selectedAccount, setSelectedAccount] = useState<string>('infobip_main');
    const [selectedWabaFilter, setSelectedWabaFilter] = useState<string>('ALL');

    // Step 2: List
    const [listName, setListName] = useState<string>('');
    const [contacts, setContacts] = useState<ParsedContact[]>([]);
    const [headers, setHeaders] = useState<string[]>([]);
    const [listStats, setListStats] = useState({ total: 0, valid: 0, invalid: 0, duplicates: 0, unsubscribed: 0 });
    const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
    const [infobipListSync, setInfobipListSync] = useState<{
        status: 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR';
        tag?: string;
        tags?: string[];
        syncedCount?: number;
        error?: string;
    }>({ status: 'IDLE' });
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Step 3: Validity
    const [validityHours, setValidityHours] = useState<number>(1);

    // Step 4: Distribution (templates & senders)
    const [allTemplates, setAllTemplates] = useState<InfobipAccountTemplate[]>([]);
    const [activeSenders, setActiveSenders] = useState<InfobipActiveSender[]>([]);
    const [isLoadingTemplates, setIsLoadingTemplates] = useState<boolean>(false);
    const [tplSearch, setTplSearch] = useState<string>('');
    const [tplHeaderFilter, setTplHeaderFilter] = useState<string>('ALL');
    const [tplLangFilter, setTplLangFilter] = useState<string>('ALL');
    const [tplVarsFilter, setTplVarsFilter] = useState<string>('ALL');
    const [distribution, setDistribution] = useState<Record<string, number>>({});

    // Step 5: Content of templates
    const [contentMode, setContentMode] = useState<'UNIFIED' | 'INDIVIDUAL'>('UNIFIED');
    const [unifiedContent, setUnifiedContent] = useState<TemplateContentConfig>({ variables: [], mediaUrl: '', buttonUrlParam: '' });
    const [individualContent, setIndividualContent] = useState<Record<string, TemplateContentConfig>>({});
    const [previewTemplateName, setPreviewTemplateName] = useState<string>('');
    const [mediaTab, setMediaTab] = useState<'DISPATCH' | 'LIBRARY' | 'UPLOAD'>('LIBRARY');
    const [mediaSearch, setMediaSearch] = useState<string>('');
    const [hostedMedia, setHostedMedia] = useState<SavedMediaItem[]>([]);
    const [isUploadingMedia, setIsUploadingMedia] = useState<boolean>(false);
    const mediaInputRef = useRef<HTMLInputElement>(null);

    // Step 6: Test
    const [testNumbers, setTestNumbers] = useState<string[]>([]);
    const [newTestNumber, setNewTestNumber] = useState<string>('');
    const [testResults, setTestResults] = useState<Record<string, TestSendResult>>({});
    const [isTestingAll, setIsTestingAll] = useState<boolean>(false);

    // Step 7: Review & Launch
    const [isLaunching, setIsLaunching] = useState<boolean>(false);
    const [launchResult, setLaunchResult] = useState<{ bulkId: string; queuedCount: number; validityHours: number } | null>(null);

    const showToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(null), 3500);
    };

    // Initial data load
    useEffect(() => {
        const cached = templateService.getCached();
        if (cached.templates && cached.templates.length > 0) {
            setAllTemplates(cached.templates);
        }
        loadInitialData(false);
    }, []);

    const loadInitialData = async (forceRefresh = false) => {
        setIsLoadingTemplates(true);
        try {
            const [tplResult, senderResult, subsResult] = await Promise.allSettled([
                templateService.fetchRecentTemplates('2026-09-21T00:00:00Z', forceRefresh),
                api.getWhatsAppSenders(),
                clientSubmissionStorage.getSubmissions()
            ]);

            if (tplResult.status === 'fulfilled' && tplResult.value?.templates) {
                setAllTemplates(tplResult.value.templates);
            }
            if (senderResult.status === 'fulfilled' && Array.isArray(senderResult.value?.senders)) {
                setActiveSenders(senderResult.value.senders);
            }
            if (subsResult.status === 'fulfilled' && Array.isArray(subsResult.value)) {
                setSubmissions(subsResult.value);
            }
            setHostedMedia(mediaStorage.getAllMedia());
        } catch (err) {
            console.warn('[QuickDispatch] Erro ao carregar dados iniciais:', err);
        } finally {
            setIsLoadingTemplates(false);
        }
    };

    const syncListToInfobip = async (targetListName: string, targetContacts: ParsedContact[]) => {
        if (!targetContacts || targetContacts.length === 0) return;
        setInfobipListSync({ status: 'SYNCING' });
        try {
            const token = getStoredAuthToken();
            const res = await fetch('/api/quick-dispatches/sync-list-infobip', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    listName: targetListName || 'lista_disparo',
                    contacts: targetContacts.map(c => ({
                        telefone: getContactPhone(c),
                        nome: getContactName(c)
                    }))
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                const tagsArr: string[] = Array.isArray(data.tags) ? data.tags : (data.tag ? [data.tag] : []);
                setInfobipListSync({
                    status: 'SYNCED',
                    tag: data.tag,
                    tags: tagsArr,
                    syncedCount: data.syncedCount
                });
                showToast(`✓ ${Number(data.syncedCount || 0).toLocaleString('pt-BR')} contatos enviados para a Infobip (${tagsArr.length} etiqueta(s): ${tagsArr.join(', ')})`);
            } else {
                setInfobipListSync({
                    status: 'ERROR',
                    error: data.error || `HTTP ${res.status}`
                });
            }
        } catch (err: any) {
            setInfobipListSync({
                status: 'ERROR',
                error: err.message
            });
        }
    };

    // Map sender phone -> InfobipActiveSender (for qualityRating)
    const senderInfoMap = useMemo(() => {
        const m = new Map<string, InfobipActiveSender>();
        for (const s of activeSenders) {
            const clean = String(s.sender || '').replace(/\D/g, '');
            if (clean) m.set(clean, s);
        }
        return m;
    }, [activeSenders]);

    // WABA list for Step 1 optional filter
    const wabaOptions = useMemo(() => {
        const set = new Set<string>();
        allTemplates.forEach(t => {
            if (t.businessAccountId) set.add(String(t.businessAccountId));
        });
        return Array.from(set);
    }, [allTemplates]);

    // Eligible templates (APPROVED)
    const eligibleTemplates = useMemo(() => {
        return allTemplates.filter(t => {
            const st = String(t.status || '').toUpperCase();
            if (st !== 'APPROVED' && st !== 'ACTIVE') return false;
            if (selectedWabaFilter !== 'ALL' && String(t.businessAccountId || '') !== selectedWabaFilter) return false;
            return true;
        });
    }, [allTemplates, selectedWabaFilter]);

    // Filtered templates for Step 4 table
    const filteredTemplates = useMemo(() => {
        return eligibleTemplates.filter(t => {
            if (tplSearch.trim()) {
                const q = tplSearch.toLowerCase();
                if (!t.name.toLowerCase().includes(q) && !(t._sender || '').includes(q)) return false;
            }
            if (tplHeaderFilter !== 'ALL' && getHeaderType(t) !== tplHeaderFilter) return false;
            if (tplLangFilter !== 'ALL') {
                const lang = String(t.language || '').toLowerCase();
                if (tplLangFilter === 'pt_BR' && !lang.startsWith('pt')) return false;
                if (tplLangFilter === 'en_US' && !lang.startsWith('en')) return false;
            }
            if (tplVarsFilter !== 'ALL') {
                const vc = extractVarCount(t);
                if (tplVarsFilter === '4+' ? vc < 4 : vc !== Number(tplVarsFilter)) return false;
            }
            return true;
        });
    }, [eligibleTemplates, tplSearch, tplHeaderFilter, tplLangFilter, tplVarsFilter]);

    // Selected templates in Step 4
    const selectedTemplates = useMemo(() => {
        return eligibleTemplates.filter(t => distribution[t.name] !== undefined);
    }, [eligibleTemplates, distribution]);

    const totalDistributed = useMemo(() => {
        return Object.values(distribution).reduce((acc, v) => acc + (Number(v) || 0), 0);
    }, [distribution]);

    const isDistributionClosed = contacts.length > 0 && totalDistributed === contacts.length;

    // Ensure previewTemplateName is always set when templates are selected
    useEffect(() => {
        if (selectedTemplates.length > 0 && !selectedTemplates.some(t => t.name === previewTemplateName)) {
            setPreviewTemplateName(selectedTemplates[0].name);
        }
    }, [selectedTemplates, previewTemplateName]);

    // Poll test DLR statuses every 5 seconds while on Step 6 and there are SENT tests
    useEffect(() => {
        if (currentStep !== 6) return;
        const sentEntries = Object.values(testResults).filter(r => r.status === 'SENT' && r.messageIds.length > 0);
        if (sentEntries.length === 0) return;

        const pollDlr = async () => {
            const allIds = sentEntries.flatMap(e => e.messageIds);
            try {
                const token = getStoredAuthToken();
                const res = await fetch('/api/quick-dispatches/test-status', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify({ messageIds: allIds })
                });
                const data = await res.json().catch(() => ({}));
                if (data.success && data.statuses) {
                    setTestResults(prev => {
                        const next = { ...prev };
                        for (const tplName of Object.keys(next)) {
                            const entry = next[tplName];
                            if (entry.status !== 'SENT') continue;
                            for (const mId of entry.messageIds) {
                                const st = data.statuses[mId];
                                if (st && st.status === 'DELIVERED') {
                                    const d = st.doneAt ? new Date(st.doneAt) : new Date();
                                    const hh = String(d.getHours()).padStart(2, '0');
                                    const mm = String(d.getMinutes()).padStart(2, '0');
                                    next[tplName] = { ...entry, status: 'DELIVERED', receivedAt: `${hh}h${mm}` };
                                    break;
                                } else if (st && st.status === 'FAILED') {
                                    next[tplName] = { ...entry, status: 'FAILED', error: st.description || 'Falha na entrega' };
                                    break;
                                }
                            }
                        }
                        return next;
                    });
                }
            } catch {}
        };

        const timer = setInterval(pollDlr, 5000);
        return () => clearInterval(timer);
    }, [currentStep, testResults]);

    // Import from Client Submission (Upload Clientes)
    const handleSelectSubmission = (subId: string) => {
        if (!subId) {
            setSelectedSubmission(null);
            return;
        }
        const sub = submissions.find(s => String(s.id) === subId);
        if (!sub) return;
        setSelectedSubmission(sub);
        const cName = sub.client_name || sub.profile_name || 'Cliente';
        const fName = sub.fileName || sub.campaign_name || `Lista_${cName}`;
        setDispatchTitle(`${cName} - ${sub.campaign_name || fName}`);
        setListName(fName);
        const subContacts = Array.isArray(sub.contacts) ? sub.contacts : [];
        setContacts(subContacts);
        setHeaders(Array.isArray(sub.headers) ? sub.headers : []);
        setListStats({
            total: subContacts.length,
            valid: subContacts.length,
            invalid: 0,
            duplicates: 0,
            unsubscribed: 0
        });
        const firstMedia = sub.media_url || sub.ads?.[0]?.media_url || '';
        const firstLink = sub.button_link || sub.ads?.[0]?.button_link || '';
        if (firstMedia) {
            setUnifiedContent(prev => ({ ...prev, mediaUrl: firstMedia }));
        }
        if (firstLink) {
            setUnifiedContent(prev => ({ ...prev, buttonUrlParam: firstLink }));
        }
        showToast(`Solicitação de "${cName}" carregada com ${subContacts.length.toLocaleString('pt-BR')} contatos!`);
        if (subContacts.length > 0) {
            syncListToInfobip(fName, subContacts);
        }
    };

    // Upload CSV / XLSX in Step 2
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsParsingFile(true);
        try {
            const analysis = await excelService.parseFile(file);
            setListName(file.name);
            setContacts(analysis.contacts);
            setHeaders(analysis.headers || []);
            const totalRows = analysis.stats?.totalRows ?? analysis.totalRows ?? analysis.contacts.length;
            const validCount = analysis.stats?.validCount ?? analysis.validCount ?? analysis.contacts.length;
            const invalidCount = analysis.stats?.invalidCount ?? analysis.invalidCount ?? 0;
            const dupCount = analysis.stats?.duplicateCount ?? analysis.duplicateCount ?? 0;
            setListStats({
                total: totalRows,
                valid: validCount,
                invalid: invalidCount,
                duplicates: dupCount,
                unsubscribed: 0
            });
            // Reset distribution counts if list changed
            if (Object.keys(distribution).length > 0) {
                distributeEqually(Object.keys(distribution), validCount);
            }
            showToast(`Planilha "${file.name}" carregada: ${validCount.toLocaleString('pt-BR')} contatos válidos!`);
            if (analysis.contacts.length > 0) {
                syncListToInfobip(file.name, analysis.contacts);
            }
        } catch (err: any) {
            alert(`Erro ao ler planilha: ${err.message}`);
        } finally {
            setIsParsingFile(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleDownloadListCsv = () => {
        if (contacts.length === 0) return;
        const rows = contacts.map(c => ({
            Telefone: getContactPhone(c),
            Nome: getContactName(c),
            ...c
        }));
        const csvKeys = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
        const csv = [
            csvKeys.join(';'),
            ...rows.map(r => csvKeys.map(k => `"${String((r as any)[k] ?? '').replace(/"/g, '""')}"`).join(';'))
        ].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${listName || 'lista_disparo'}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // Step 4: Distribution helpers
    const distributeEqually = (tplNames: string[], totalCount: number) => {
        if (tplNames.length === 0) {
            setDistribution({});
            return;
        }
        const base = Math.floor(totalCount / tplNames.length);
        const rem = totalCount % tplNames.length;
        const next: Record<string, number> = {};
        tplNames.forEach((name, idx) => {
            next[name] = base + (idx < rem ? 1 : 0);
        });
        setDistribution(next);
    };

    const toggleTemplateSelection = (t: InfobipAccountTemplate) => {
        setDistribution(prev => {
            const next = { ...prev };
            if (next[t.name] !== undefined) {
                delete next[t.name];
            } else {
                const currentSum = Object.values(next).reduce((a, b) => a + (Number(b) || 0), 0);
                next[t.name] = Math.max(0, contacts.length - currentSum);
            }
            return next;
        });
    };

    const updateTemplateQuota = (tplName: string, val: number) => {
        const clean = Math.max(0, Math.floor(Number(val) || 0));
        setDistribution(prev => ({ ...prev, [tplName]: clean }));
    };

    // Step 5: Content helpers
    const maxVarCountSelected = useMemo(() => {
        return selectedTemplates.reduce((max, t) => Math.max(max, extractVarCount(t)), 0);
    }, [selectedTemplates]);

    const anySelectedHasMedia = useMemo(() => {
        return selectedTemplates.some(t => ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(getHeaderType(t)));
    }, [selectedTemplates]);

    const getTemplateContent = (tplName: string): TemplateContentConfig => {
        if (contentMode === 'UNIFIED') return unifiedContent;
        return individualContent[tplName] || { variables: [], mediaUrl: unifiedContent.mediaUrl, buttonUrlParam: unifiedContent.buttonUrlParam };
    };

    const updateVarText = (tplName: string | null, varIdx: number, value: string) => {
        if (contentMode === 'UNIFIED' || !tplName) {
            setUnifiedContent(prev => {
                const vars = [...prev.variables];
                vars[varIdx] = value;
                return { ...prev, variables: vars };
            });
        } else {
            setIndividualContent(prev => {
                const cur = prev[tplName] || { variables: [], mediaUrl: '', buttonUrlParam: '' };
                const vars = [...cur.variables];
                vars[varIdx] = value;
                return { ...prev, [tplName]: { ...cur, variables: vars } };
            });
        }
    };

    const appendFormattingOrCol = (tplName: string | null, varIdx: number, snippet: string) => {
        const current = (contentMode === 'UNIFIED' || !tplName)
            ? (unifiedContent.variables[varIdx] || '')
            : (individualContent[tplName]?.variables?.[varIdx] || '');
        updateVarText(tplName, varIdx, `${current}${snippet}`);
    };

    const handleUploadNewMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploadingMedia(true);
        try {
            const res = await api.uploadMedia(file);
            if (res.success && res.url) {
                const saved = mediaStorage.saveMedia({
                    name: file.name,
                    originalName: file.name,
                    url: res.url,
                    type: file.type.startsWith('video') ? 'video' : (file.type.startsWith('image') ? 'image' : 'document'),
                    size: `${(file.size / 1024).toFixed(1)} KB`
                });
                setHostedMedia(mediaStorage.getAllMedia());
                setUnifiedContent(prev => ({ ...prev, mediaUrl: saved.url }));
                showToast(`Mídia "${file.name}" hospedada e selecionada!`);
            } else {
                alert('Erro ao enviar mídia.');
            }
        } catch (err: any) {
            alert(`Erro ao enviar mídia: ${err.message}`);
        } finally {
            setIsUploadingMedia(false);
            if (mediaInputRef.current) mediaInputRef.current.value = '';
        }
    };

    // Save current step progress to PostgreSQL
    const saveProgressToServer = async (nextStep: number) => {
        setIsSavingStep(true);
        setSavedIndicator('Salvando...');
        const token = getStoredAuthToken();
        const configPayload = {
            selectedAccount,
            selectedWabaFilter,
            listName,
            listStats,
            validityHours,
            distribution,
            contentMode,
            unifiedContent,
            individualContent,
            testNumbers
        };
        try {
            if (!dispatchId) {
                const res = await fetch('/api/quick-dispatches', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify({
                        title: dispatchTitle,
                        submissionId: selectedSubmission?.id || null,
                        currentStep: nextStep,
                        config: configPayload
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (data.success && data.item?.id) {
                    setDispatchId(data.item.id);
                }
            } else {
                await fetch(`/api/quick-dispatches/${dispatchId}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify({
                        title: dispatchTitle,
                        currentStep: nextStep,
                        config: configPayload,
                        testResults
                    })
                });
            }
            setSavedIndicator('Salvo');
        } catch {
            setSavedIndicator('Salvo localmente');
        } finally {
            setIsSavingStep(false);
        }
    };

    const handleAdvanceStep = async () => {
        if (currentStep === 2 && contacts.length === 0) {
            alert('Carregue uma planilha ou selecione uma lista de contatos antes de avançar.');
            return;
        }
        if (currentStep === 4) {
            if (selectedTemplates.length === 0) {
                alert('Selecione ao menos um template para continuar.');
                return;
            }
            if (!isDistributionClosed) {
                alert(`A soma das mensagens (${totalDistributed.toLocaleString('pt-BR')}) precisa fechar exatamente com os ${contacts.length.toLocaleString('pt-BR')} contatos válidos.`);
                return;
            }
        }
        const next = Math.min(7, currentStep + 1);
        await saveProgressToServer(next);
        setCurrentStep(next);
        setMaxUnlockedStep(prev => Math.max(prev, next));
    };

    // Build Infobip templateData for a specific template & contact
    const buildTemplateData = (t: InfobipAccountTemplate, contact?: ParsedContact) => {
        const cfg = getTemplateContent(t.name);
        const varCount = extractVarCount(t);
        const placeholders: string[] = [];
        for (let i = 0; i < varCount; i++) {
            const resolved = interpolateTemplateVar(cfg.variables[i] || '', contact).trim();
            placeholders.push(resolved || '-');
        }
        const data: any = {
            body: { placeholders }
        };
        const hType = getHeaderType(t);
        if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(hType) && cfg.mediaUrl) {
            data.header = {
                type: hType,
                mediaUrl: cfg.mediaUrl
            };
            if (hType === 'DOCUMENT') {
                data.header.filename = 'documento.pdf';
            }
        }
        const hasUrlBtn = Array.isArray(t.structure?.buttons) && t.structure.buttons.some((b: any) => b.type === 'URL' && String(b.url || '').includes('{{'));
        if (hasUrlBtn && cfg.buttonUrlParam) {
            data.buttons = [{ type: 'URL', parameter: cfg.buttonUrlParam }];
        }
        return data;
    };

    // Step 6: Send test for 1 template
    const handleAddTestNumber = () => {
        const clean = newTestNumber.replace(/\D/g, '');
        if (clean.length < 10) return alert('Informe um número válido com DDD (ex: 11999998888).');
        const withDdi = (clean.length === 10 || clean.length === 11) ? `55${clean}` : clean;
        if (!testNumbers.includes(withDdi)) {
            setTestNumbers(prev => [...prev, withDdi]);
        }
        setNewTestNumber('');
    };

    const handleSendTestForTemplate = async (t: InfobipAccountTemplate) => {
        if (testNumbers.length === 0) {
            alert('Adicione ao menos um número de teste antes de enviar.');
            return;
        }
        const sender = String(t._sender || '').replace(/\D/g, '');
        if (!sender) {
            alert(`O template "${t.name}" não possui número remetente vinculado.`);
            return;
        }
        setTestResults(prev => ({
            ...prev,
            [t.name]: { templateName: t.name, sender, status: 'SENDING', messageIds: [] }
        }));

        try {
            const token = getStoredAuthToken();
            const sampleContact = contacts[0];
            const res = await fetch('/api/quick-dispatches/send-test', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    sender,
                    templateName: t.name,
                    language: t.language || 'pt_BR',
                    testNumbers,
                    templateData: buildTemplateData(t, sampleContact)
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || `Erro HTTP ${res.status}`);
            }
            const resultsArr: any[] = data.results || [];
            const okItems = resultsArr.filter(r => r.ok);
            const failItems = resultsArr.filter(r => !r.ok);
            const messageIds = okItems.map(r => r.messageId).filter(Boolean);
            const now = new Date();
            const hhmm = `${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;

            if (okItems.length > 0) {
                const anyDelivered = okItems.some(r => r.status === 'DELIVERED');
                setTestResults(prev => ({
                    ...prev,
                    [t.name]: {
                        templateName: t.name,
                        sender,
                        status: anyDelivered ? 'DELIVERED' : 'SENT',
                        messageIds,
                        sentAt: hhmm,
                        receivedAt: anyDelivered ? hhmm : undefined
                    }
                }));
            } else {
                setTestResults(prev => ({
                    ...prev,
                    [t.name]: {
                        templateName: t.name,
                        sender,
                        status: 'FAILED',
                        messageIds: [],
                        error: failItems[0]?.error || 'Falha no envio do teste'
                    }
                }));
            }
        } catch (err: any) {
            setTestResults(prev => ({
                ...prev,
                [t.name]: {
                    templateName: t.name,
                    sender,
                    status: 'FAILED',
                    messageIds: [],
                    error: err.message
                }
            }));
        }
    };

    const handleTestRemaining = async () => {
        if (testNumbers.length === 0) return alert('Adicione ao menos um número de teste.');
        setIsTestingAll(true);
        const pending = selectedTemplates.filter(t => {
            const st = testResults[t.name]?.status;
            return !st || st === 'IDLE' || st === 'FAILED';
        });
        for (const t of pending) {
            await handleSendTestForTemplate(t);
        }
        setIsTestingAll(false);
    };

    // Step 7: Launch real campaign into Redis Queue
    const handleLaunchCampaign = async () => {
        if (!isDistributionClosed) {
            alert('A distribuição precisa fechar 100% dos contatos válidos antes de disparar.');
            return;
        }
        if (!window.confirm(`Confirmar disparo real de ${contacts.length.toLocaleString('pt-BR')} mensagens usando ${selectedTemplates.length} template(s) com validade de ${validityHours}h?`)) {
            return;
        }

        setIsLaunching(true);
        try {
            const messages: any[] = [];
            let cursor = 0;

            for (const t of selectedTemplates) {
                const quota = Number(distribution[t.name]) || 0;
                if (quota <= 0) continue;
                const sender = String(t._sender || '').replace(/\D/g, '');
                const slice = contacts.slice(cursor, cursor + quota);
                cursor += slice.length;

                for (const c of slice) {
                    const destPhone = getContactPhone(c);
                    if (!destPhone) continue;
                    messages.push({
                        from: sender,
                        to: destPhone,
                        content: {
                            templateName: t.name,
                            templateData: buildTemplateData(t, c),
                            language: t.language || 'pt_BR'
                        }
                    });
                }
            }

            const token = getStoredAuthToken();
            const res = await fetch('/api/quick-dispatches/launch', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    dispatchId,
                    campaignName: dispatchTitle,
                    listName: listName || 'Lista_Disparo_Rapido',
                    validityHours,
                    messages
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || `Erro HTTP ${res.status}`);
            }

            setLifecycleStage('DISPARANDO');
            setLaunchResult({
                bulkId: data.bulkId,
                queuedCount: data.queuedCount,
                validityHours: data.validityHours
            });
            showToast(`Disparo iniciado com sucesso! ${data.queuedCount.toLocaleString('pt-BR')} mensagens na fila (Bulk ID: ${data.bulkId}).`);
        } catch (err: any) {
            alert(`Erro ao iniciar disparo: ${err.message}`);
        } finally {
            setIsLaunching(false);
        }
    };

    const testedCount = selectedTemplates.filter(t => {
        const st = testResults[t.name]?.status;
        return st === 'SENT' || st === 'DELIVERED';
    }).length;

    const activePreviewTemplate = selectedTemplates.find(t => t.name === previewTemplateName) || selectedTemplates[0] || null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '40px' }}>
            {toast && (
                <div style={{
                    position: 'fixed',
                    bottom: '24px',
                    right: '24px',
                    background: '#0f172a',
                    color: '#fff',
                    padding: '10px 16px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    zIndex: 1300,
                    boxShadow: '0 10px 25px rgba(0,0,0,0.2)'
                }}>
                    {toast}
                </div>
            )}

            {/* TOP CYCLE BAR (Recebido -> Configurando -> Disparando -> Realizado) */}
            <div style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '9px',
                            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <Zap size={18} />
                        </div>
                        <div>
                            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
                                Disparo Rápido
                            </h2>
                            <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: '#64748b' }}>
                                Configure o disparo etapa por etapa, teste nos celulares e envie via API Oficial Infobip + Redis.
                            </p>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <select
                            value={selectedSubmission ? String(selectedSubmission.id) : ''}
                            onChange={e => handleSelectSubmission(e.target.value)}
                            style={{
                                height: '34px',
                                borderRadius: '7px',
                                border: '1px solid #cbd5e1',
                                padding: '0 10px',
                                fontSize: '12.5px',
                                background: '#f8fafc',
                                color: '#0f172a',
                                maxWidth: '280px'
                            }}
                        >
                            <option value="">Importar de Upload Clientes (Opcional)...</option>
                            {submissions.slice(0, 30).map(s => (
                                <option key={String(s.id)} value={String(s.id)}>
                                    {s.client_name || s.profile_name || 'Cliente'} — {s.fileName || s.campaign_name || 'Lista'} ({(s.contacts?.length || 0).toLocaleString('pt-BR')} contatos)
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={() => loadInitialData(true)}
                            className="btn-secondary"
                            style={{ height: '34px', fontSize: '12.5px', padding: '0 10px', borderRadius: '7px' }}
                        >
                            <RefreshCw size={13} className={isLoadingTemplates ? 'animate-spin' : ''} />
                            Atualizar Infobip
                        </button>
                    </div>
                </div>

                {/* Progress bar of the 4 macro stages */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', alignItems: 'center' }}>
                    {(['RECEBIDO', 'CONFIGURANDO', 'DISPARANDO', 'REALIZADO'] as const).map((st, idx) => {
                        const order = { RECEBIDO: 0, CONFIGURANDO: 1, DISPARANDO: 2, REALIZADO: 3 };
                        const active = order[lifecycleStage] >= idx;
                        const labels = ['Recebido', 'Configurando', 'Disparando', 'Realizado'];
                        return (
                            <div key={st} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{
                                    height: '4px',
                                    borderRadius: '999px',
                                    background: active ? '#10b981' : '#e2e8f0'
                                }} />
                                <span style={{
                                    fontSize: '11.5px',
                                    fontWeight: active ? 700 : 500,
                                    color: active ? '#047857' : '#94a3b8'
                                }}>
                                    {labels[idx]}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* OPTIONAL CLIENT SOLICITATION CARD (when imported from Upload Clientes) */}
            {selectedSubmission && (
                <div style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '16px 20px'
                }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>
                        Solicitação do Cliente
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 260px) 1fr', gap: '16px', alignItems: 'start' }}>
                        {/* Mini WhatsApp Preview */}
                        <div style={{
                            background: '#efeae2',
                            borderRadius: '10px',
                            padding: '10px',
                            border: '1px solid #e2e8f0'
                        }}>
                            <div style={{ background: '#ffffff', borderRadius: '8px', padding: '8px', fontSize: '12px', color: '#1e293b' }}>
                                {(selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url) && (
                                    <div style={{ marginBottom: '6px', borderRadius: '6px', overflow: 'hidden', background: '#0f172a', textAlign: 'center' }}>
                                        {/\.(mp4|webm|mov)(\?|$)/i.test(selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url || '') ? (
                                            <video src={selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url} style={{ width: '100%', maxHeight: '130px', objectFit: 'cover' }} controls />
                                        ) : (
                                            <img src={selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url} alt="Mídia" style={{ width: '100%', maxHeight: '130px', objectFit: 'cover' }} />
                                        )}
                                    </div>
                                )}
                                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                                    {selectedSubmission.ad_copy || selectedSubmission.ads?.[0]?.ad_copy || selectedSubmission.campaign_name || 'Sem prévia de texto'}
                                </div>
                                {(selectedSubmission.button_link || selectedSubmission.ads?.[0]?.button_link) && (
                                    <div style={{ marginTop: '8px', paddingTop: '6px', borderTop: '1px solid #f1f5f9', textAlign: 'center', color: '#0284c7', fontWeight: 600 }}>
                                        🔗 Saiba mais
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Metadata rows */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                                <span><strong style={{ color: '#64748b', marginRight: '10px' }}>Lista de contatos:</strong> {listName} • {contacts.length.toLocaleString('pt-BR')} linhas</span>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button type="button" onClick={() => setShowContactsModal(true)} className="btn-secondary" style={{ height: '26px', fontSize: '11.5px', padding: '0 8px' }}>
                                        <Eye size={12} /> Ver lista
                                    </button>
                                    <button type="button" onClick={handleDownloadListCsv} className="btn-secondary" style={{ height: '26px', fontSize: '11.5px', padding: '0 8px' }}>
                                        <Download size={12} /> Baixar
                                    </button>
                                </div>
                            </div>
                            {(selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url) && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '500px' }}>
                                        <strong style={{ color: '#64748b', marginRight: '10px' }}>Mídia:</strong> {selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url}
                                    </span>
                                    <a href={selectedSubmission.media_url || selectedSubmission.ads?.[0]?.media_url} target="_blank" rel="noreferrer" className="btn-secondary" style={{ height: '26px', fontSize: '11.5px', padding: '0 8px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                        Abrir
                                    </a>
                                </div>
                            )}
                            {(selectedSubmission.button_link || selectedSubmission.ads?.[0]?.button_link) && (
                                <div style={{ padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                                    <strong style={{ color: '#64748b', marginRight: '10px' }}>Link:</strong> {selectedSubmission.button_link || selectedSubmission.ads?.[0]?.button_link}
                                </div>
                            )}
                            <div style={{ padding: '6px 0' }}>
                                <strong style={{ color: '#64748b', marginRight: '10px' }}>Empresa / Cliente:</strong> {selectedSubmission.client_name || selectedSubmission.profile_name || 'Não informado'} {selectedSubmission.ddd ? `(DDD ${selectedSubmission.ddd})` : ''}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* MAIN 7-STEP CONFIGURATION CARD */}
            <div style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                overflow: 'hidden',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)'
            }}>
                {/* Header + Horizontal 7-Step Stepper */}
                <div style={{ padding: '16px 22px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Configuração do Disparo
                            </div>
                            <div style={{ fontSize: '12.5px', color: '#475569' }}>
                                Preencha uma etapa por vez. &quot;Avançar&quot; salva a etapa e abre a seguinte, até o teste e o envio.
                            </div>
                        </div>
                        <span style={{
                            fontSize: '11.5px',
                            fontWeight: 600,
                            color: savedIndicator === 'Salvo' ? '#059669' : '#64748b',
                            background: savedIndicator === 'Salvo' ? '#ecfdf5' : '#f1f5f9',
                            padding: '3px 10px',
                            borderRadius: '999px'
                        }}>
                            • {savedIndicator}
                        </span>
                    </div>

                    {/* 7-Step Pills */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
                        {STEPS.map((st, idx) => {
                            const isCurrent = currentStep === st.id;
                            const isCompleted = currentStep > st.id || maxUnlockedStep > st.id;
                            const canClick = st.id <= maxUnlockedStep || st.id === currentStep;
                            return (
                                <React.Fragment key={st.id}>
                                    <button
                                        type="button"
                                        disabled={!canClick}
                                        onClick={() => canClick && setCurrentStep(st.id)}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            padding: '6px 10px',
                                            borderRadius: '999px',
                                            border: isCurrent ? '1.5px solid #059669' : '1px solid #e2e8f0',
                                            background: isCurrent ? '#ecfdf5' : '#ffffff',
                                            color: isCurrent ? '#065f46' : (isCompleted ? '#0f172a' : '#94a3b8'),
                                            fontSize: '12px',
                                            fontWeight: isCurrent ? 700 : 600,
                                            cursor: canClick ? 'pointer' : 'not-allowed',
                                            whiteSpace: 'nowrap'
                                        }}
                                    >
                                        <span style={{
                                            width: '20px',
                                            height: '20px',
                                            borderRadius: '999px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: '11px',
                                            fontWeight: 700,
                                            background: isCurrent ? '#059669' : (isCompleted ? '#d1fae5' : '#f1f5f9'),
                                            color: isCurrent ? '#ffffff' : (isCompleted ? '#059669' : '#64748b')
                                        }}>
                                            {isCompleted && !isCurrent ? <Check size={12} /> : st.id}
                                        </span>
                                        {st.label}
                                    </button>
                                    {idx < STEPS.length - 1 && (
                                        <div style={{ width: '16px', height: '1.5px', background: isCompleted ? '#6ee7b7' : '#e2e8f0', flexShrink: 0 }} />
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </div>
                </div>

                {/* STEP BODY */}
                <div style={{ padding: '22px' }}>

                    {/* ==================== ETAPA 1: CONTA ==================== */}
                    {currentStep === 1 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '580px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Conta</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    Por onde o disparo sai. Listas, números e templates seguem a conta escolhida.
                                </p>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#1e293b', marginBottom: '6px' }}>
                                    Nome da Campanha / Disparo
                                </label>
                                <input
                                    type="text"
                                    value={dispatchTitle}
                                    onChange={e => setDispatchTitle(e.target.value)}
                                    placeholder="Ex: Disparo Campanha 29/12"
                                    style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 12px', fontSize: '13.5px' }}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#1e293b', marginBottom: '6px' }}>
                                    Conta de envio
                                </label>
                                <select
                                    value={selectedAccount}
                                    onChange={e => setSelectedAccount(e.target.value)}
                                    style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 12px', fontSize: '13.5px', background: '#fff' }}
                                >
                                    <option value="infobip_main">Conta Principal Infobip (API Oficial Conectada)</option>
                                </select>
                            </div>

                            {wabaOptions.length > 0 && (
                                <div>
                                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#1e293b', marginBottom: '6px' }}>
                                        Filtrar por WABA / BM (Opcional)
                                    </label>
                                    <select
                                        value={selectedWabaFilter}
                                        onChange={e => setSelectedWabaFilter(e.target.value)}
                                        style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 12px', fontSize: '13.5px', background: '#fff' }}
                                    >
                                        <option value="ALL">Todas as WABAs conectadas ({eligibleTemplates.length} templates aprovados)</option>
                                        {wabaOptions.map(w => (
                                            <option key={w} value={w}>WABA ID: {w}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ==================== ETAPA 2: LISTA ==================== */}
                    {currentStep === 2 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '660px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Lista</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    A versão preparada da lista que recebe o disparo.
                                </p>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".xlsx,.xls,.csv,.tsv"
                                onChange={handleFileUpload}
                                style={{ display: 'none' }}
                            />

                            {contacts.length > 0 ? (
                                <div style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '10px',
                                    padding: '16px',
                                    background: '#f8fafc',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '10px'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <FileSpreadsheet size={18} color="#059669" />
                                            <strong style={{ fontSize: '14px', color: '#0f172a' }}>{listName || 'Lista carregada'}</strong>
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <button type="button" onClick={() => setShowContactsModal(true)} className="btn-secondary" style={{ height: '30px', fontSize: '12px', padding: '0 10px' }}>
                                                <Eye size={13} /> Ver contatos
                                            </button>
                                            <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary" style={{ height: '30px', fontSize: '12px', padding: '0 10px' }}>
                                                <Upload size={13} /> Trocar a lista do envio
                                            </button>
                                        </div>
                                    </div>
                                    <div style={{ fontSize: '12.5px', color: '#334155', fontWeight: 500 }}>
                                        <strong style={{ color: '#059669' }}>{listStats.valid.toLocaleString('pt-BR')} válidos</strong>, {listStats.invalid.toLocaleString('pt-BR')} inválidos, {listStats.duplicates.toLocaleString('pt-BR')} duplicados, {listStats.unsubscribed} retirados por descadastro
                                    </div>
                                    {/* Status de sincronização automática da lista na Infobip People */}
                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '8px',
                                        flexWrap: 'wrap',
                                        padding: '8px 10px',
                                        borderRadius: '7px',
                                        background: infobipListSync.status === 'SYNCED' ? '#ecfdf5' : (infobipListSync.status === 'ERROR' ? '#fef2f2' : '#eff6ff'),
                                        border: `1px solid ${infobipListSync.status === 'SYNCED' ? '#a7f3d0' : (infobipListSync.status === 'ERROR' ? '#fecaca' : '#bfdbfe')}`,
                                        fontSize: '12px'
                                    }}>
                                        <span style={{
                                            fontWeight: 600,
                                            color: infobipListSync.status === 'SYNCED' ? '#065f46' : (infobipListSync.status === 'ERROR' ? '#b91c1c' : '#1e40af')
                                        }}>
                                            {infobipListSync.status === 'SYNCING' && `⏳ Enviando ${contacts.length.toLocaleString('pt-BR')} contatos automaticamente para a Infobip...`}
                                            {infobipListSync.status === 'SYNCED' && `✅ Lista enviada para a Infobip (${Number(infobipListSync.syncedCount || 0).toLocaleString('pt-BR')} contatos • Etiquetas: ${(infobipListSync.tags && infobipListSync.tags.length > 0 ? infobipListSync.tags.join(', ') : infobipListSync.tag)})`}
                                            {infobipListSync.status === 'ERROR' && `⚠️ Falha ao enviar lista para Infobip People: ${infobipListSync.error}`}
                                            {infobipListSync.status === 'IDLE' && 'Lista pronta para sincronizar com a Infobip'}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={infobipListSync.status === 'SYNCING'}
                                            onClick={() => syncListToInfobip(listName, contacts)}
                                            className="btn-secondary"
                                            style={{ height: '26px', fontSize: '11.5px', padding: '0 8px' }}
                                        >
                                            {infobipListSync.status === 'SYNCING' ? 'Enviando...' : 'Reenviar p/ Infobip'}
                                        </button>
                                    </div>
                                    {headers.length > 0 && (
                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                            <span style={{ fontSize: '11.5px', color: '#64748b' }}>Colunas detectadas:</span>
                                            {headers.map(h => (
                                                <span key={h} style={{ fontSize: '11px', background: '#e0f2fe', color: '#0369a1', padding: '2px 7px', borderRadius: '5px', fontWeight: 600 }}>
                                                    {`{${h}}`}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    style={{
                                        border: '2px dashed #cbd5e1',
                                        borderRadius: '12px',
                                        padding: '36px 20px',
                                        textAlign: 'center',
                                        cursor: 'pointer',
                                        background: '#f8fafc'
                                    }}
                                >
                                    <Upload size={28} color="#059669" style={{ margin: '0 auto 10px auto' }} />
                                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                                        {isParsingFile ? 'Processando e higienizando planilha...' : 'Clique para enviar planilha (.xlsx ou .csv)'}
                                    </div>
                                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                                        Higienização automática de telefones, remoção de duplicados e leitura de variáveis.
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ==================== ETAPA 3: VALIDADE ==================== */}
                    {currentStep === 3 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '420px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Validade</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    Prazo para as mensagens saírem, de 1 a 24 horas.
                                </p>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#1e293b', marginBottom: '6px' }}>
                                    Validade em horas
                                </label>
                                <select
                                    value={validityHours}
                                    onChange={e => setValidityHours(Number(e.target.value))}
                                    style={{ width: '100%', height: '40px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 12px', fontSize: '13.5px', background: '#fff' }}
                                >
                                    {Array.from({ length: 24 }, (_, i) => i + 1).map(h => (
                                        <option key={h} value={h}>{h} {h === 1 ? 'hora' : 'horas'}</option>
                                    ))}
                                </select>
                                <p style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                                    A validade conta a partir do envio. O que não sair nesse prazo expira automaticamente na fila.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* ==================== ETAPA 4: DISTRIBUIÇÃO ==================== */}
                    {currentStep === 4 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Distribuição</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    Marque os templates da conta que vão no disparo e diga quantas mensagens cada um leva. A soma precisa fechar os <strong>{contacts.length.toLocaleString('pt-BR')}</strong> contatos válidos da lista.
                                </p>
                            </div>

                            {/* Distributed Progress Bar */}
                            <div style={{
                                padding: '14px 16px',
                                borderRadius: '10px',
                                border: isDistributionClosed ? '1px solid #6ee7b7' : '1px solid #cbd5e1',
                                background: isDistributionClosed ? '#ecfdf5' : '#f8fafc'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                                        Distribuído: {totalDistributed.toLocaleString('pt-BR')} de {contacts.length.toLocaleString('pt-BR')}
                                    </span>
                                    <span style={{
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        color: isDistributionClosed ? '#059669' : '#b45309'
                                    }}>
                                        {isDistributionClosed
                                            ? '✓ Soma fechada'
                                            : totalDistributed < contacts.length
                                                ? `Faltam ${(contacts.length - totalDistributed).toLocaleString('pt-BR')}`
                                                : `Excedeu ${(totalDistributed - contacts.length).toLocaleString('pt-BR')}`}
                                    </span>
                                </div>
                                <div style={{ height: '7px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                                    <div style={{
                                        height: '100%',
                                        width: `${contacts.length > 0 ? Math.min(100, (totalDistributed / contacts.length) * 100) : 0}%`,
                                        background: isDistributionClosed ? '#10b981' : (totalDistributed > contacts.length ? '#dc2626' : '#f59e0b'),
                                        transition: 'width 0.2s ease'
                                    }} />
                                </div>
                            </div>

                            {/* Filters + Equal Distribution */}
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
                                    <div style={{ position: 'relative', minWidth: '200px', flex: 1 }}>
                                        <Search size={14} color="#64748b" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                                        <input
                                            type="text"
                                            placeholder="Buscar template ou número..."
                                            value={tplSearch}
                                            onChange={e => setTplSearch(e.target.value)}
                                            style={{ width: '100%', height: '34px', paddingLeft: '30px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12.5px' }}
                                        />
                                    </div>
                                    <select value={tplHeaderFilter} onChange={e => setTplHeaderFilter(e.target.value)} style={{ height: '34px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 8px', fontSize: '12.5px' }}>
                                        <option value="ALL">Cabeçalho: Todos</option>
                                        <option value="VIDEO">Vídeo</option>
                                        <option value="IMAGE">Imagem</option>
                                        <option value="DOCUMENT">Documento</option>
                                        <option value="NONE">Sem mídia</option>
                                    </select>
                                    <select value={tplLangFilter} onChange={e => setTplLangFilter(e.target.value)} style={{ height: '34px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 8px', fontSize: '12.5px' }}>
                                        <option value="ALL">Idioma: Todos</option>
                                        <option value="pt_BR">Português (BR)</option>
                                        <option value="en_US">Inglês</option>
                                    </select>
                                    <select value={tplVarsFilter} onChange={e => setTplVarsFilter(e.target.value)} style={{ height: '34px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 8px', fontSize: '12.5px' }}>
                                        <option value="ALL">Variáveis: Todas</option>
                                        <option value="0">0 variáveis</option>
                                        <option value="1">1 variável</option>
                                        <option value="2">2 variáveis</option>
                                        <option value="3">3 variáveis</option>
                                        <option value="4+">4+ variáveis</option>
                                    </select>
                                </div>
                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                                        {selectedTemplates.length} de {eligibleTemplates.length} elegíveis
                                    </span>
                                    <button
                                        type="button"
                                        disabled={selectedTemplates.length === 0}
                                        onClick={() => distributeEqually(selectedTemplates.map(t => t.name), contacts.length)}
                                        className="btn-secondary"
                                        style={{ height: '34px', fontSize: '12px', padding: '0 10px' }}
                                    >
                                        Distribuir igualmente
                                    </button>
                                    {selectedTemplates.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setDistribution({})}
                                            className="btn-secondary"
                                            style={{ height: '34px', fontSize: '12px', padding: '0 10px', color: '#dc2626' }}
                                        >
                                            Limpar escolha
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Selected chips */}
                            {selectedTemplates.length > 0 && (
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                    {selectedTemplates.map(t => (
                                        <span key={t.name} style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            background: '#ffffff',
                                            border: '1px solid #a7f3d0',
                                            color: '#065f46',
                                            padding: '3px 9px',
                                            borderRadius: '999px',
                                            fontSize: '12px',
                                            fontWeight: 600
                                        }}>
                                            {t.name} <strong>{(distribution[t.name] || 0).toLocaleString('pt-BR')}</strong>
                                            <button type="button" onClick={() => toggleTemplateSelection(t)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b', padding: 0 }}>
                                                <X size={12} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* Templates Table */}
                            <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', maxHeight: '380px', overflowY: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                                    <thead style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 1 }}>
                                        <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11px', textTransform: 'uppercase' }}>
                                            <th style={{ padding: '10px 12px', width: '36px' }}></th>
                                            <th style={{ padding: '10px 12px' }}>Template</th>
                                            <th style={{ padding: '10px 12px' }}>Variáveis</th>
                                            <th style={{ padding: '10px 12px' }}>Cabeçalho</th>
                                            <th style={{ padding: '10px 12px' }}>Idioma</th>
                                            <th style={{ padding: '10px 12px' }}>Número Vinculado</th>
                                            <th style={{ padding: '10px 12px', width: '120px' }}>Mensagens</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredTemplates.map(t => {
                                            const isChecked = distribution[t.name] !== undefined;
                                            const cleanSender = String(t._sender || '').replace(/\D/g, '');
                                            const sInfo = senderInfoMap.get(cleanSender);
                                            const quality = String(sInfo?.qualityRating || 'UNKNOWN').toUpperCase();
                                            const isLowQuality = quality === 'LOW' || quality === 'RED';
                                            const qualityLabel = quality === 'HIGH' || quality === 'GREEN' ? 'Alta' : (quality === 'MEDIUM' || quality === 'YELLOW' ? 'Média' : (isLowQuality ? 'Baixa' : 'Desconhecida'));
                                            const hType = getHeaderType(t);
                                            return (
                                                <tr key={`${t.name}_${cleanSender}`} style={{ borderBottom: '1px solid #f1f5f9', background: isChecked ? '#f0fdf4' : '#ffffff' }}>
                                                    <td style={{ padding: '10px 12px' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onChange={() => toggleTemplateSelection(t)}
                                                            style={{ width: '16px', height: '16px', accentColor: '#059669', cursor: 'pointer' }}
                                                        />
                                                    </td>
                                                    <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>{t.name}</td>
                                                    <td style={{ padding: '10px 12px', color: '#475569' }}>{extractVarCount(t)}</td>
                                                    <td style={{ padding: '10px 12px', color: '#475569' }}>
                                                        {hType === 'VIDEO' ? 'Vídeo' : hType === 'IMAGE' ? 'Imagem' : hType === 'DOCUMENT' ? 'Documento' : 'Texto'}
                                                    </td>
                                                    <td style={{ padding: '10px 12px', color: '#475569' }}>
                                                        {String(t.language || '').toLowerCase().startsWith('en') ? 'Inglês' : 'Português (BR)'}
                                                    </td>
                                                    <td style={{ padding: '10px 12px' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                            <span style={{ fontWeight: 500, color: '#1e293b' }}>{formatPhoneBR(cleanSender)}</span>
                                                            <span style={{
                                                                fontSize: '10.5px',
                                                                fontWeight: 700,
                                                                padding: '1px 6px',
                                                                borderRadius: '4px',
                                                                background: isLowQuality ? '#fee2e2' : (qualityLabel === 'Alta' ? '#dcfce7' : '#f1f5f9'),
                                                                color: isLowQuality ? '#b91c1c' : (qualityLabel === 'Alta' ? '#15803d' : '#64748b')
                                                            }}>
                                                                {qualityLabel}
                                                            </span>
                                                        </div>
                                                        {isLowQuality && (
                                                            <div style={{ fontSize: '10.5px', color: '#b45309', marginTop: '2px' }}>
                                                                ⚠️ Aviso: Qualidade baixa
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '10px 12px' }}>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            disabled={!isChecked}
                                                            value={isChecked ? (distribution[t.name] ?? 0) : ''}
                                                            onChange={e => updateTemplateQuota(t.name, Number(e.target.value))}
                                                            style={{
                                                                width: '92px',
                                                                height: '32px',
                                                                borderRadius: '6px',
                                                                border: '1px solid #cbd5e1',
                                                                padding: '0 8px',
                                                                fontSize: '12.5px',
                                                                fontWeight: 600,
                                                                background: isChecked ? '#ffffff' : '#f1f5f9'
                                                            }}
                                                        />
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {filteredTemplates.length === 0 && (
                                            <tr>
                                                <td colSpan={7} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                                                    Nenhum template aprovado encontrado com esses filtros.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* ==================== ETAPA 5: CONTEÚDO DOS TEMPLATES ==================== */}
                    {currentStep === 5 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(280px, 0.9fr)', gap: '20px', alignItems: 'start' }}>
                            {/* Left: Variables + Media + Buttons */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Conteúdo dos templates</h3>
                                        <p style={{ margin: '3px 0 0 0', fontSize: '12.5px', color: '#64748b' }}>
                                            {contentMode === 'UNIFIED'
                                                ? `${selectedTemplates.length} template(s) — o que você preencher aqui vale para todos.`
                                                : `Editando individualmente: ${activePreviewTemplate?.name || ''}`}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setContentMode(prev => prev === 'UNIFIED' ? 'INDIVIDUAL' : 'UNIFIED')}
                                        className="btn-secondary"
                                        style={{ height: '32px', fontSize: '12px', padding: '0 10px' }}
                                    >
                                        {contentMode === 'UNIFIED' ? 'Preencher um por um' : 'Voltar p/ modo unificado'}
                                    </button>
                                </div>

                                {contentMode === 'INDIVIDUAL' && selectedTemplates.length > 1 && (
                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                        {selectedTemplates.map(t => (
                                            <button
                                                key={t.name}
                                                type="button"
                                                onClick={() => setPreviewTemplateName(t.name)}
                                                style={{
                                                    padding: '5px 10px',
                                                    borderRadius: '6px',
                                                    border: activePreviewTemplate?.name === t.name ? '1.5px solid #059669' : '1px solid #cbd5e1',
                                                    background: activePreviewTemplate?.name === t.name ? '#ecfdf5' : '#fff',
                                                    fontSize: '12px',
                                                    fontWeight: 600,
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                {t.name}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Variables inputs */}
                                {(() => {
                                    const targetTpl = contentMode === 'INDIVIDUAL' ? activePreviewTemplate : null;
                                    const vCount = targetTpl ? extractVarCount(targetTpl) : maxVarCountSelected;
                                    const curCfg = targetTpl ? getTemplateContent(targetTpl.name) : unifiedContent;
                                    if (vCount === 0) {
                                        return (
                                            <div style={{ padding: '12px 14px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '12.5px', color: '#475569' }}>
                                                Os templates selecionados não possuem variáveis no corpo da mensagem.
                                            </div>
                                        );
                                    }
                                    return Array.from({ length: vCount }, (_, idx) => (
                                        <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                                                <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#0f172a' }}>
                                                    Variável {idx + 1} ({`{{${idx + 1}}}`})
                                                </label>
                                                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                                    <button type="button" onClick={() => appendFormattingOrCol(targetTpl?.name || null, idx, '*negrito*')} className="btn-secondary" style={{ height: '26px', padding: '0 7px', fontSize: '11.5px', fontWeight: 700 }}>B</button>
                                                    <button type="button" onClick={() => appendFormattingOrCol(targetTpl?.name || null, idx, '_itálico_')} className="btn-secondary" style={{ height: '26px', padding: '0 7px', fontSize: '11.5px', fontStyle: 'italic' }}>I</button>
                                                    <button type="button" onClick={() => appendFormattingOrCol(targetTpl?.name || null, idx, '~tachado~')} className="btn-secondary" style={{ height: '26px', padding: '0 7px', fontSize: '11.5px', textDecoration: 'line-through' }}>S</button>
                                                    <select
                                                        value=""
                                                        onChange={e => {
                                                            if (e.target.value) appendFormattingOrCol(targetTpl?.name || null, idx, `{${e.target.value}}`);
                                                        }}
                                                        style={{ height: '26px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '11.5px', padding: '0 6px', background: '#fff' }}
                                                    >
                                                        <option value="">Inserir variável...</option>
                                                        <option value="nome">{'{nome}'}</option>
                                                        {headers.map(h => (
                                                            <option key={h} value={h}>{`{${h}}`}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                            <input
                                                type="text"
                                                value={curCfg.variables[idx] || ''}
                                                onChange={e => updateVarText(targetTpl?.name || null, idx, e.target.value)}
                                                placeholder={`Texto fixo ou coluna da lista (ex: {nome} ou {info_${idx + 1}})`}
                                                style={{ width: '100%', height: '38px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 12px', fontSize: '13px' }}
                                            />
                                        </div>
                                    ));
                                })()}

                                {/* Header Media Selector */}
                                {anySelectedHasMedia && (
                                    <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                            <strong style={{ fontSize: '13px', color: '#0f172a' }}>Mídia do cabeçalho</strong>
                                            <div style={{ display: 'flex', gap: '4px' }}>
                                                {(['DISPATCH', 'LIBRARY', 'UPLOAD'] as const).map(tab => (
                                                    <button
                                                        key={tab}
                                                        type="button"
                                                        onClick={() => setMediaTab(tab)}
                                                        style={{
                                                            padding: '4px 9px',
                                                            borderRadius: '6px',
                                                            border: mediaTab === tab ? '1px solid #059669' : '1px solid #cbd5e1',
                                                            background: mediaTab === tab ? '#ecfdf5' : '#fff',
                                                            color: mediaTab === tab ? '#065f46' : '#475569',
                                                            fontSize: '11.5px',
                                                            fontWeight: 600,
                                                            cursor: 'pointer'
                                                        }}
                                                    >
                                                        {tab === 'DISPATCH' ? 'Do disparo' : tab === 'LIBRARY' ? 'Já carregadas' : 'Enviar nova'}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <input
                                            type="text"
                                            value={contentMode === 'UNIFIED' ? unifiedContent.mediaUrl : (activePreviewTemplate ? getTemplateContent(activePreviewTemplate.name).mediaUrl : '')}
                                            onChange={e => {
                                                const val = e.target.value;
                                                if (contentMode === 'UNIFIED' || !activePreviewTemplate) {
                                                    setUnifiedContent(prev => ({ ...prev, mediaUrl: val }));
                                                } else {
                                                    setIndividualContent(prev => ({
                                                        ...prev,
                                                        [activePreviewTemplate.name]: { ...getTemplateContent(activePreviewTemplate.name), mediaUrl: val }
                                                    }));
                                                }
                                            }}
                                            placeholder="Cole a URL direta da imagem/vídeo (https://...) ou escolha abaixo"
                                            style={{ width: '100%', height: '36px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 10px', fontSize: '12.5px', background: '#fff' }}
                                        />

                                        {mediaTab === 'LIBRARY' && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                <input
                                                    type="text"
                                                    placeholder="Buscar mídia na biblioteca..."
                                                    value={mediaSearch}
                                                    onChange={e => setMediaSearch(e.target.value)}
                                                    style={{ width: '100%', height: '32px', borderRadius: '6px', border: '1px solid #cbd5e1', padding: '0 10px', fontSize: '12px', background: '#fff' }}
                                                />
                                                <div style={{ maxHeight: '140px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                    {hostedMedia
                                                        .filter(m => !mediaSearch.trim() || m.name.toLowerCase().includes(mediaSearch.toLowerCase()))
                                                        .slice(0, 20)
                                                        .map(m => (
                                                            <button
                                                                key={m.id}
                                                                type="button"
                                                                onClick={() => setUnifiedContent(prev => ({ ...prev, mediaUrl: m.url }))}
                                                                style={{
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    gap: '8px',
                                                                    padding: '6px 10px',
                                                                    borderRadius: '6px',
                                                                    border: unifiedContent.mediaUrl === m.url ? '1.5px solid #059669' : '1px solid #e2e8f0',
                                                                    background: unifiedContent.mediaUrl === m.url ? '#ecfdf5' : '#fff',
                                                                    cursor: 'pointer',
                                                                    textAlign: 'left',
                                                                    fontSize: '12px'
                                                                }}
                                                            >
                                                                {m.type === 'video' ? <Video size={14} color="#2563eb" /> : <ImageIcon size={14} color="#059669" />}
                                                                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
                                                            </button>
                                                        ))}
                                                    {hostedMedia.length === 0 && (
                                                        <div style={{ fontSize: '12px', color: '#64748b', padding: '8px' }}>Nenhuma mídia na biblioteca ainda.</div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {mediaTab === 'UPLOAD' && (
                                            <div>
                                                <input ref={mediaInputRef} type="file" accept="image/*,video/*,.pdf" onChange={handleUploadNewMedia} style={{ display: 'none' }} />
                                                <button type="button" disabled={isUploadingMedia} onClick={() => mediaInputRef.current?.click()} className="btn-secondary" style={{ width: '100%', height: '38px', fontSize: '12.5px' }}>
                                                    <Upload size={14} /> {isUploadingMedia ? 'Enviando mídia...' : 'Selecionar arquivo de imagem/vídeo para hospedar'}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Dynamic URL button param (if needed) */}
                                <div>
                                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                                        Parâmetro dinâmico de botão URL (Opcional — somente se o template tiver botão com {'{{1}}'})
                                    </label>
                                    <input
                                        type="text"
                                        value={unifiedContent.buttonUrlParam}
                                        onChange={e => setUnifiedContent(prev => ({ ...prev, buttonUrlParam: e.target.value }))}
                                        placeholder="Ex: slug-do-encurtador ou código da oferta"
                                        style={{ width: '100%', height: '36px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 10px', fontSize: '12.5px' }}
                                    />
                                </div>
                            </div>

                            {/* Right: Live WhatsApp Preview */}
                            <div style={{
                                border: '1px solid #e2e8f0',
                                borderRadius: '12px',
                                padding: '14px',
                                background: '#f8fafc',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '10px'
                            }}>
                                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Prévia</div>
                                {selectedTemplates.length > 0 && (
                                    <select
                                        value={activePreviewTemplate?.name || ''}
                                        onChange={e => setPreviewTemplateName(e.target.value)}
                                        style={{ width: '100%', height: '34px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 8px', fontSize: '12.5px', background: '#fff' }}
                                    >
                                        {selectedTemplates.map(t => (
                                            <option key={t.name} value={t.name}>{t.name}</option>
                                        ))}
                                    </select>
                                )}
                                {activePreviewTemplate && (
                                    <div style={{ background: '#efeae2', borderRadius: '10px', padding: '12px' }}>
                                        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '10px', boxShadow: '0 1px 2px rgba(0,0,0,0.08)', fontSize: '12.5px', color: '#111827' }}>
                                            {(() => {
                                                const cfg = getTemplateContent(activePreviewTemplate.name);
                                                const hType = getHeaderType(activePreviewTemplate);
                                                if (['IMAGE', 'VIDEO'].includes(hType) && cfg.mediaUrl) {
                                                    return (
                                                        <div style={{ marginBottom: '8px', borderRadius: '6px', overflow: 'hidden', background: '#0f172a' }}>
                                                            {hType === 'VIDEO' ? (
                                                                <video src={cfg.mediaUrl} style={{ width: '100%', maxHeight: '170px', objectFit: 'cover' }} controls />
                                                            ) : (
                                                                <img src={cfg.mediaUrl} alt="Header" style={{ width: '100%', maxHeight: '170px', objectFit: 'cover' }} />
                                                            )}
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            })()}
                                            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                                                {renderPreviewBody(activePreviewTemplate, getTemplateContent(activePreviewTemplate.name).variables, contacts[0])}
                                            </div>
                                            {activePreviewTemplate.structure?.footer?.text && (
                                                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
                                                    {activePreviewTemplate.structure.footer.text}
                                                </div>
                                            )}
                                            {Array.isArray(activePreviewTemplate.structure?.buttons) && activePreviewTemplate.structure.buttons.length > 0 && (
                                                <div style={{ marginTop: '8px', borderTop: '1px solid #f1f5f9', paddingTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                    {activePreviewTemplate.structure.buttons.map((b: any, i: number) => (
                                                        <div key={i} style={{ textAlign: 'center', color: '#0284c7', fontWeight: 600, fontSize: '12px', padding: '3px 0' }}>
                                                            {b.type === 'URL' ? '🔗 ' : '↩️ '}{b.text}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ==================== ETAPA 6: TESTE ==================== */}
                    {currentStep === 6 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Teste</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    Cada template escolhido sai pelo seu número vinculado para os números de teste. Confira no celular antes do envio real.
                                </p>
                            </div>

                            {/* Test numbers manager */}
                            <div style={{ padding: '14px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Números de Teste</div>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    {testNumbers.map(num => (
                                        <span key={num} style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            background: '#fff',
                                            border: '1px solid #cbd5e1',
                                            padding: '4px 10px',
                                            borderRadius: '999px',
                                            fontSize: '12.5px',
                                            fontWeight: 600
                                        }}>
                                            {formatPhoneBR(num)}
                                            <button type="button" onClick={() => setTestNumbers(prev => prev.filter(n => n !== num))} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8', padding: 0 }}>
                                                <X size={12} />
                                            </button>
                                        </span>
                                    ))}
                                    {testNumbers.length === 0 && (
                                        <span style={{ fontSize: '12.5px', color: '#94a3b8' }}>Nenhum número de teste adicionado ainda.</span>
                                    )}
                                </div>
                                <div style={{ display: 'flex', gap: '8px', maxWidth: '420px' }}>
                                    <input
                                        type="text"
                                        value={newTestNumber}
                                        onChange={e => setNewTestNumber(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddTestNumber())}
                                        placeholder="Com DDD, ex: 11999998888"
                                        style={{ flex: 1, height: '36px', borderRadius: '7px', border: '1px solid #cbd5e1', padding: '0 10px', fontSize: '13px', background: '#fff' }}
                                    />
                                    <button type="button" onClick={handleAddTestNumber} className="btn-secondary" style={{ height: '36px', padding: '0 14px', fontSize: '12.5px' }}>
                                        Adicionar
                                    </button>
                                </div>
                            </div>

                            {/* Tested Progress */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 600 }}>
                                <span>Testados: {testedCount} de {selectedTemplates.length} templates</span>
                                <span style={{ color: testedCount === selectedTemplates.length ? '#059669' : '#b45309' }}>
                                    {testedCount === selectedTemplates.length ? 'Todos testados!' : `Faltam ${selectedTemplates.length - testedCount}`}
                                </span>
                            </div>

                            {/* Test table */}
                            <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                                    <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11px', textTransform: 'uppercase' }}>
                                        <tr>
                                            <th style={{ padding: '10px 12px' }}>Template</th>
                                            <th style={{ padding: '10px 12px' }}>Sai por</th>
                                            <th style={{ padding: '10px 12px' }}>Prévia</th>
                                            <th style={{ padding: '10px 12px' }}>Teste</th>
                                            <th style={{ padding: '10px 12px', textAlign: 'right' }}>Ação</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedTemplates.map(t => {
                                            const res = testResults[t.name];
                                            const previewTxt = renderPreviewBody(t, getTemplateContent(t.name).variables, contacts[0]);
                                            return (
                                                <tr key={t.name} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                    <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>
                                                        <div>{t.name}</div>
                                                        <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 400 }}>
                                                            {extractVarCount(t)} var • {getHeaderType(t)}
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{formatPhoneBR(t._sender)}</td>
                                                    <td style={{ padding: '10px 12px', maxWidth: '300px', color: '#334155' }}>
                                                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                                            {previewTxt}
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                                                        {!res || res.status === 'IDLE' ? (
                                                            <span style={{ color: '#94a3b8' }}>Não testado</span>
                                                        ) : res.status === 'SENDING' ? (
                                                            <span style={{ color: '#0284c7', fontWeight: 600 }}>Enviando...</span>
                                                        ) : res.status === 'DELIVERED' ? (
                                                            <span style={{ background: '#dcfce7', color: '#15803d', padding: '3px 8px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700 }}>
                                                                ● Recebido às {res.receivedAt}
                                                            </span>
                                                        ) : res.status === 'SENT' ? (
                                                            <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700 }}>
                                                                ● Enviado às {res.sentAt}
                                                            </span>
                                                        ) : (
                                                            <span style={{ color: '#dc2626', fontSize: '11.5px', fontWeight: 600 }} title={res.error}>
                                                                ❌ {res.error || 'Erro'}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                                                        <button
                                                            type="button"
                                                            disabled={res?.status === 'SENDING'}
                                                            onClick={() => handleSendTestForTemplate(t)}
                                                            className="btn-secondary"
                                                            style={{ height: '30px', fontSize: '12px', padding: '0 10px' }}
                                                        >
                                                            {res && (res.status === 'SENT' || res.status === 'DELIVERED') ? 'Testar de novo' : 'Enviar teste'}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {testedCount < selectedTemplates.length && (
                                <div style={{
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    background: '#fffbeb',
                                    border: '1px solid #fde68a',
                                    color: '#92400e',
                                    fontSize: '12.5px',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: '8px'
                                }}>
                                    <span>⚠️ {selectedTemplates.length - testedCount} template(s) ainda sem teste. Um teste evita enviar {contacts.length.toLocaleString('pt-BR')} mensagens com variável errada.</span>
                                    <button type="button" disabled={isTestingAll} onClick={handleTestRemaining} className="btn-primary" style={{ height: '32px', fontSize: '12px', padding: '0 12px', background: '#059669' }}>
                                        {isTestingAll ? 'Testando...' : 'Testar o que falta'}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ==================== ETAPA 7: REVISÃO E ENVIO ==================== */}
                    {currentStep === 7 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>Revisão e envio</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                                    Confira todos os dados antes de iniciar o disparo na fila oficial Infobip + Redis.
                                </p>
                            </div>

                            {launchResult ? (
                                <div style={{
                                    padding: '24px',
                                    borderRadius: '12px',
                                    background: '#ecfdf5',
                                    border: '1.5px solid #6ee7b7',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '10px',
                                    alignItems: 'flex-start'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px', fontWeight: 700, color: '#065f46' }}>
                                        <CheckCircle2 size={22} color="#059669" />
                                        Disparo enfileirado e em andamento!
                                    </div>
                                    <div style={{ fontSize: '13px', color: '#047857' }}>
                                        <strong>{launchResult.queuedCount.toLocaleString('pt-BR')}</strong> mensagens enviadas para o motor Redis/Infobip com <strong>Bulk ID: {launchResult.bulkId}</strong> e validade de <strong>{launchResult.validityHours}h</strong>.
                                    </div>
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                                        {onNavigateToMonitor && (
                                            <button type="button" onClick={onNavigateToMonitor} className="btn-primary" style={{ height: '36px', padding: '0 16px', background: '#059669' }}>
                                                Acompanhar no Monitor em Tempo Real
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                                        <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Conta & Campanha</div>
                                            <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>{dispatchTitle}</div>
                                            <div style={{ fontSize: '12px', color: '#475569' }}>Infobip API Oficial</div>
                                        </div>
                                        <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Lista Válida</div>
                                            <div style={{ fontSize: '14px', fontWeight: 700, color: '#059669', marginTop: '4px' }}>{contacts.length.toLocaleString('pt-BR')} contatos</div>
                                            <div style={{ fontSize: '12px', color: '#475569' }}>{listName || 'Planilha carregada'}</div>
                                        </div>
                                        <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Validade</div>
                                            <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>{validityHours} {validityHours === 1 ? 'hora' : 'horas'}</div>
                                            <div style={{ fontSize: '12px', color: '#475569' }}>Expira automaticamente após prazo</div>
                                        </div>
                                        <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Testes</div>
                                            <div style={{ fontSize: '14px', fontWeight: 700, color: testedCount === selectedTemplates.length ? '#059669' : '#b45309', marginTop: '4px' }}>
                                                {testedCount} de {selectedTemplates.length} testados
                                            </div>
                                            <div style={{ fontSize: '12px', color: '#475569' }}>{testNumbers.length} número(s) de teste</div>
                                        </div>
                                    </div>

                                    <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                                        <div style={{ padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                                            Resumo da Distribuição ({selectedTemplates.length} templates • {totalDistributed.toLocaleString('pt-BR')} mensagens)
                                        </div>
                                        <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px' }}>
                                            {selectedTemplates.map(t => (
                                                <div key={t.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                                                    <span>
                                                        <strong>{t.name}</strong> <span style={{ color: '#64748b' }}>({formatPhoneBR(t._sender)})</span>
                                                    </span>
                                                    <strong style={{ color: '#059669' }}>{(distribution[t.name] || 0).toLocaleString('pt-BR')} mensagens</strong>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* FOOTER NAVIGATION */}
                <div style={{
                    padding: '14px 22px',
                    borderTop: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px'
                }}>
                    <div>
                        {currentStep > 1 && !launchResult && (
                            <button
                                type="button"
                                onClick={() => setCurrentStep(prev => Math.max(1, prev - 1))}
                                className="btn-secondary"
                                style={{ height: '36px', padding: '0 14px', fontSize: '13px', borderRadius: '8px' }}
                            >
                                <ChevronLeft size={15} /> Voltar
                            </button>
                        )}
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        {currentStep < 7 ? (
                            <button
                                type="button"
                                disabled={isSavingStep}
                                onClick={handleAdvanceStep}
                                className="btn-primary"
                                style={{ height: '36px', padding: '0 18px', fontSize: '13px', borderRadius: '8px', background: '#059669' }}
                            >
                                {isSavingStep
                                    ? 'Salvando...'
                                    : (currentStep === 6 && testedCount < selectedTemplates.length ? 'Seguir sem testar todos' : 'Avançar')}
                                <ChevronRight size={15} />
                            </button>
                        ) : !launchResult && (
                            <button
                                type="button"
                                disabled={isLaunching || !isDistributionClosed}
                                onClick={handleLaunchCampaign}
                                className="btn-primary"
                                style={{
                                    height: '38px',
                                    padding: '0 22px',
                                    fontSize: '13.5px',
                                    fontWeight: 700,
                                    borderRadius: '8px',
                                    background: '#059669',
                                    opacity: (isLaunching || !isDistributionClosed) ? 0.6 : 1
                                }}
                            >
                                <Send size={15} />
                                {isLaunching ? 'Enfileirando disparo...' : `Confirmar e Disparar (${contacts.length.toLocaleString('pt-BR')} msgs)`}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* MODAL: VER LISTA DE CONTATOS */}
            {showContactsModal && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1300, padding: '20px' }}>
                    <div style={{ width: '100%', maxWidth: '640px', maxHeight: '80vh', background: '#fff', borderRadius: '12px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong>Prévia da Lista ({contacts.length.toLocaleString('pt-BR')} contatos válidos)</strong>
                            <button type="button" onClick={() => setShowContactsModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer' }}><X size={16} /></button>
                        </div>
                        <div style={{ overflowY: 'auto', padding: '12px 18px', fontSize: '12.5px' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                                        <th style={{ padding: '6px' }}>#</th>
                                        <th style={{ padding: '6px' }}>Telefone</th>
                                        <th style={{ padding: '6px' }}>Nome</th>
                                        {headers.filter(h => !['telefone', 'nome', 'phone', 'name'].includes(h.toLowerCase())).slice(0, 4).map(h => (
                                            <th key={h} style={{ padding: '6px' }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {contacts.slice(0, 100).map((c, i) => (
                                        <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '6px', color: '#94a3b8' }}>{i + 1}</td>
                                            <td style={{ padding: '6px', fontWeight: 600 }}>{getContactPhone(c) || '-'}</td>
                                            <td style={{ padding: '6px' }}>{getContactName(c) || '-'}</td>
                                            {headers.filter(h => !['telefone', 'nome', 'phone', 'name'].includes(h.toLowerCase())).slice(0, 4).map(h => (
                                                <td key={h} style={{ padding: '6px', color: '#475569' }}>{c[h] || '-'}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {contacts.length > 100 && (
                                <div style={{ textAlign: 'center', padding: '10px', color: '#64748b', fontSize: '12px' }}>
                                    Exibindo os primeiros 100 de {contacts.length.toLocaleString('pt-BR')} contatos.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
export default QuickDispatchWizard;

