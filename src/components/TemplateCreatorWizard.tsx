import React, { useState, useMemo, useRef } from 'react';
import {
    Sparkles,
    CheckCircle2,
    ArrowRight,
    ArrowLeft,
    Smartphone,
    Layers,
    Image as ImageIcon,
    Video,
    Link as LinkIcon,
    MessageSquare,
    Copy,
    Check,
    Send,
    Plus,
    X,
    AlertCircle,
    RotateCcw,
    Trash2,
    Edit2,
    Download,
    Activity,
    Code,
    Sliders,
    Zap,
    ExternalLink,
    Scissors,
    FileSpreadsheet,
    UploadCloud,
    Clock
} from 'lucide-react';
import { InfobipAccountTemplate, RotatorTarget, ClientSubmission, SubmissionAd } from '../types';
import { wabaStorage } from '../services/wabaStorage';
import { templateService } from '../services/templateService';
import { clientSubmissionStorage } from '../services/clientSubmissionStorage';
import { api, LUIS_BASE } from '../services/api';
import { SpreadsheetCleaner } from './SpreadsheetCleaner';
import { MediaHostingManager } from './MediaHostingManager';
import { rotatorStorage } from '../services/rotatorStorage';
import {
    generateRandomOrderNumber,
    PRESET_4V_TEXT,
    PRESET_4V_RIFA_TEXT,
    PRESET_4V_CORBAN_TEXT,
    PRESET_4V_TESTE_TEXT,
    generate4VExamples,
    generate4VCorbanExamples,
    generate4VTesteExamples
} from '../services/templateHelper';

export type ActivePresetType = 1 | 2 | 3 | 4 | '4_corban' | '4_teste';

interface TemplateCreatorWizardProps {
    onCreated?: (templateName: string) => void;
    onCancel?: () => void;
}

// Bulk row definition
export type BulkRow = {
    suffix: string;
    sender: string;
    headerType: 'NONE' | 'IMAGE' | 'VIDEO';
    mediaUrl: string;
    hasButtons: boolean;
    buttonUrls: string[];
    buttonTexts: string[];
    buttonTypes: ('url' | 'reply')[];
};

export interface CampaignBatch {
    id: string;
    prefix: string;
    rows: BulkRow[];
    collapsed?: boolean;
}

// Leandro standard presets
const PRESET_1_VAR = 'Olá, {{1}}\n\nConcluímos a análise da sua simulação e o resultado está disponivel para verificar.\n\nCaso não queira receber mais atualizações, envie SAIR';
const PRESET_2_VARS = 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.';
const PRESET_3_VARS = 'Olá, {{1}}\n\nConcluímos a análise da sua simulação {{2}}\n\n{{3}}\n\nCaso não queira receber mais atualizações, envie SAIR';
const DEFAULT_FOOTER = 'Digite "sair" para não receber mais mensagens';

// 4V Preset
const PRESET_4_VARS = PRESET_4V_TEXT;

const LEANDRO_EXAMPLES_1 = ['Leandro'];
const LEANDRO_EXAMPLES_2 = ['Leandro', '7164427'];
const LEANDRO_EXAMPLES_3 = [
    'Rafael',
    'Recebemos a confirmação do pagamento',
    'Referente ao protocolo nº 7164427'
];

export const TemplateCreatorWizard: React.FC<TemplateCreatorWizardProps> = ({
    onCreated,
    onCancel
}) => {
    // Top Tabs: 'WIZARD' (Individual) vs 'BULK' (Gerar em Massa)
    const [creationMode, setCreationMode] = useState<'WIZARD' | 'BULK'>('WIZARD');

    // Quick Tools Drawer: 'cleaner' (Higienizar Planilha) | 'media' (Upload de Mídias) | null
    const [activeToolDrawer, setActiveToolDrawer] = useState<'cleaner' | 'media' | null>(null);

    // Individual Wizard Steps: 1, 2, 3, 4
    const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

    // ==========================================
    // BASE STATE (Category is ALWAYS UTILITY)
    // ==========================================
    const category = 'UTILITY'; // Strict Meta rule: sempre utilidade
    const [language, setLanguage] = useState<'pt_BR' | 'en_US'>('pt_BR');
    const [templateName, setTemplateName] = useState('notificacao_cobranca_01');

    // Senders from saved WABAs or free text input (empty by default, never locked)
    const savedWabas = useMemo(() => wabaStorage.getSavedWabas(), []);
    const [selectedSender, setSelectedSender] = useState<string>('');

    // Header & Media (Only NONE, IMAGE, VIDEO per user directive)
    const [headerType, setHeaderType] = useState<'NONE' | 'IMAGE' | 'VIDEO'>('IMAGE');
    const [mediaUrl, setMediaUrl] = useState('https://i.imgur.com/PSkg9mi.jpeg');

    // Message Body & Variables (Template 4V com presets rápidos)
    const [activePreset, setActivePreset] = useState<ActivePresetType>(4);
    const [bodyText, setBodyText] = useState(PRESET_4_VARS);
    const [variableExamples, setVariableExamples] = useState<{ [key: string]: string }>(() => {
        const ex = generate4VExamples();
        return {
            '1': ex[0],
            '2': ex[1],
            '3': ex[2],
            '4': ex[3]
        };
    });

    // Footer & Buttons
    const [footerText, setFooterText] = useState(DEFAULT_FOOTER);
    const [buttonCount, setButtonCount] = useState<1 | 2>(1);

    // Button 1
    const [button1Type, setButton1Type] = useState<'URL' | 'QUICK_REPLY'>('URL');
    const [button1Text, setButton1Text] = useState('Clique Aqui');
    const [button1Url, setButton1Url] = useState('https://fastdispatch.com.br/r/ivo');

    // Button 2
    const [button2Type, setButton2Type] = useState<'URL' | 'QUICK_REPLY'>('QUICK_REPLY');
    const [button2Text, setButton2Text] = useState('Não Reconheço');
    const [button2Url, setButton2Url] = useState('');

    // ==========================================
    // BULK GENERATION STATE (GERAR EM MASSA)
    // ==========================================
    const [globalSender, setGlobalSender] = useState<string>('');
    const [globalLinkInput, setGlobalLinkInput] = useState<string>('https://fastdispatch.com.br/r/ivo');
    const [globalMediaUrl, setGlobalMediaUrl] = useState<string>('https://i.imgur.com/PSkg9mi.jpeg');
    const [globalHeaderType, setGlobalHeaderType] = useState<'NONE' | 'IMAGE' | 'VIDEO'>('IMAGE');
    const [enableBulkCustomText, setEnableBulkCustomText] = useState(false);
    const [autoDeleteAfter1h, setAutoDeleteAfter1h] = useState(false);

    // Link Shortener & Rotator PRO inline state
    const [shortenerOriginal, setShortenerOriginal] = useState('');
    const [shortenerResult, setShortenerResult] = useState('');
    const [isShortening, setIsShortening] = useState(false);
    const [copiedShortLink, setCopiedShortLink] = useState(false);
    const [inlineRotatorMode, setInlineRotatorMode] = useState<'SIMPLE' | 'ROTATOR'>('SIMPLE');
    const [inlineRotatorTitle, setInlineRotatorTitle] = useState('');
    const [inlineRotatorSlug, setInlineRotatorSlug] = useState('');
    const [inlineTargets, setInlineTargets] = useState<RotatorTarget[]>([
        { url: '', weight: 1 },
        { url: '', weight: 1 }
    ]);

    // Bulk campaigns
    const [campaigns, setCampaigns] = useState<CampaignBatch[]>([
        {
            id: 'camp_1',
            prefix: 'campanha_notificacao_1_',
            rows: [
                {
                    suffix: '001',
                    sender: '',
                    headerType: 'IMAGE',
                    mediaUrl: 'https://i.imgur.com/PSkg9mi.jpeg',
                    hasButtons: true,
                    buttonUrls: ['https://fastdispatch.com.br/r/ivo'],
                    buttonTexts: ['Clique Aqui'],
                    buttonTypes: ['url']
                },
                {
                    suffix: '002',
                    sender: '',
                    headerType: 'IMAGE',
                    mediaUrl: 'https://i.imgur.com/PSkg9mi.jpeg',
                    hasButtons: true,
                    buttonUrls: ['https://fastdispatch.com.br/r/ivo'],
                    buttonTexts: ['Clique Aqui'],
                    buttonTypes: ['url']
                }
            ]
        }
    ]);

    const [queueSize, setQueueSize] = useState<number>(5);
    const [isGeneratingBulk, setIsGeneratingBulk] = useState(false);
    const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0, message: '' });
    const abortBulkRef = useRef(false);
    const [operationSuccesses, setOperationSuccesses] = useState<{ name: string; timestamp: string }[]>([]);
    const [operationErrors, setOperationErrors] = useState<{ name: string; error: string; payload?: any; timestamp: string }[]>([]);

    // ==========================================
    // PAYLOAD VIEWER & MANUAL JSON EDITOR STATE
    // ==========================================
    const [payloadViewFormat, setPayloadViewFormat] = useState<'INFOBIP' | 'META_DIRECT'>('INFOBIP');
    const [isEditingPayload, setIsEditingPayload] = useState(false);
    const [manualPayloadStr, setManualPayloadStr] = useState('');
    const [copiedJson, setCopiedJson] = useState(false);

    // Wizard submission state
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitSuccess, setSubmitSuccess] = useState(false);
    const [lastCreatedName, setLastCreatedName] = useState('');

    // Sanitization for template name
    const handleNameChange = (val: string) => {
        const sanitized = val
            .toLowerCase()
            .replace(/\s+/g, '_')
            .replace(/[^a-z0-9_]/g, '')
            .slice(0, 512);
        setTemplateName(sanitized);
    };

    // Detect variables {{1}}, {{2}}...
    const detectedVariables = useMemo(() => {
        const matches = bodyText.match(/\{\{(\d+)\}\}/g) || [];
        const unique = Array.from(new Set(matches.map(m => m.replace(/[{}]/g, ''))));
        return unique.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    }, [bodyText]);

    // Apply Presets (1, 2, 3, 4, 4_corban, 4_teste)
    const handleApplyPreset = (presetKey: ActivePresetType) => {
        setActivePreset(presetKey);
        if (presetKey === 1) {
            setBodyText(PRESET_1_VAR);
            setVariableExamples({ '1': LEANDRO_EXAMPLES_1[0] });
        } else if (presetKey === 2) {
            setBodyText(PRESET_2_VARS);
            setVariableExamples({ '1': LEANDRO_EXAMPLES_2[0], '2': LEANDRO_EXAMPLES_2[1] });
        } else if (presetKey === 3) {
            setBodyText(PRESET_3_VARS);
            setVariableExamples({
                '1': LEANDRO_EXAMPLES_3[0],
                '2': LEANDRO_EXAMPLES_3[1],
                '3': LEANDRO_EXAMPLES_3[2]
            });
        } else if (presetKey === 4) {
            setBodyText(PRESET_4_VARS);
            const ex = generate4VExamples();
            setVariableExamples({
                '1': ex[0],
                '2': ex[1],
                '3': ex[2],
                '4': ex[3]
            });
        } else if (presetKey === '4_corban') {
            setBodyText(PRESET_4V_CORBAN_TEXT);
            const ex = generate4VCorbanExamples();
            setVariableExamples({
                '1': ex[0],
                '2': ex[1],
                '3': ex[2],
                '4': ex[3]
            });
        } else if (presetKey === '4_teste') {
            setBodyText(PRESET_4V_TESTE_TEXT);
            const ex = generate4VTesteExamples();
            setVariableExamples({
                '1': ex[0],
                '2': ex[1],
                '3': ex[2],
                '4': ex[3]
            });
        }
    };

    // Gera novos números aleatórios para o pedido (11 dígitos rotativos)
    const handleRandomizeCodes = () => {
        const orderNum = generateRandomOrderNumber();
        setVariableExamples(prev => ({
            ...prev,
            '1': prev['1'] || 'Geraldo',
            '2': `seu pedido de número ${orderNum} está próximo de sair para entrega`,
            '3': prev['3'] || 'Esperamos que goste!',
            '4': prev['4'] || 'Para rastrear seu pedido, clique abaixo.'
        }));
    };

    // Build buttons array
    const effectiveButtons = useMemo(() => {
        const btns: { type: 'URL' | 'QUICK_REPLY'; text: string; url?: string }[] = [];
        if (button1Type === 'URL') {
            btns.push({ type: 'URL', text: button1Text || 'Clique Aqui', url: button1Url || 'https://site.com' });
        } else {
            btns.push({ type: 'QUICK_REPLY', text: button1Text || 'Confirmar' });
        }

        if (buttonCount === 2) {
            if (button2Type === 'URL') {
                btns.push({ type: 'URL', text: button2Text || 'Mais Informações', url: button2Url || 'https://site.com' });
            } else {
                btns.push({ type: 'QUICK_REPLY', text: button2Text || 'Não Reconheço' });
            }
        }
        return btns;
    }, [buttonCount, button1Type, button1Text, button1Url, button2Type, button2Text, button2Url]);

    // Examples array for body
    const bodyExamplesArray = useMemo(() => {
        if (detectedVariables.length === 0) return [];
        return detectedVariables.map(v => variableExamples[v] || `Amostra ${v}`);
    }, [detectedVariables, variableExamples]);

    // ==========================================
    // PAYLOAD BUILDERS
    // ==========================================
    const buildInfobipPayload = (
        name: string,
        overrideHeaderType?: 'NONE' | 'IMAGE' | 'VIDEO',
        overrideMediaUrl?: string,
        overrideButtons?: { type: 'URL' | 'QUICK_REPLY'; text: string; url?: string }[],
        overrideExamples?: string[]
    ) => {
        const finalHeader = overrideHeaderType !== undefined ? overrideHeaderType : headerType;
        const finalMedia = overrideMediaUrl !== undefined ? overrideMediaUrl : mediaUrl;
        const finalButtons = overrideButtons !== undefined ? overrideButtons : effectiveButtons;
        const finalExamples = overrideExamples !== undefined ? overrideExamples : bodyExamplesArray;

        const structure: any = {
            body: {
                text: bodyText,
                ...(finalExamples.length > 0 ? { examples: finalExamples } : {})
            }
        };

        if (finalHeader !== 'NONE') {
            const defaultMedia = finalHeader === 'VIDEO' ? 'https://i.imgur.com/uE1VzrO.mp4' : 'https://i.imgur.com/PSkg9mi.jpeg';
            structure.header = {
                format: finalHeader,
                example: finalMedia || defaultMedia
            };
        }

        if (footerText.trim()) {
            structure.footer = { text: footerText };
        }

        if (finalButtons.length > 0) {
            structure.buttons = finalButtons.map(b => ({
                type: b.type,
                text: b.text,
                ...(b.type === 'URL' ? { url: b.url || 'https://site.com' } : {})
            }));
        }

        return {
            name: name || templateName || 'template_exemplo',
            language: language || 'pt_BR',
            category: 'UTILITY',
            structure
        };
    };

    const buildMetaDirectPayload = (
        name: string,
        overrideHeaderType?: 'NONE' | 'IMAGE' | 'VIDEO',
        overrideMediaUrl?: string,
        overrideButtons?: { type: 'URL' | 'QUICK_REPLY'; text: string; url?: string }[],
        overrideExamples?: string[]
    ) => {
        const finalHeader = overrideHeaderType !== undefined ? overrideHeaderType : headerType;
        const finalMedia = overrideMediaUrl !== undefined ? overrideMediaUrl : mediaUrl;
        const finalButtons = overrideButtons !== undefined ? overrideButtons : effectiveButtons;
        const finalExamples = overrideExamples !== undefined ? overrideExamples : bodyExamplesArray;

        const components: any[] = [
            {
                type: 'BODY',
                text: bodyText,
                ...(finalExamples.length > 0 ? {
                    example: {
                        body_text: [finalExamples]
                    }
                } : {})
            }
        ];

        if (finalHeader !== 'NONE') {
            const defaultMedia = finalHeader === 'VIDEO' ? 'https://i.imgur.com/uE1VzrO.mp4' : 'https://i.imgur.com/PSkg9mi.jpeg';
            components.push({
                type: 'HEADER',
                format: finalHeader,
                example: {
                    header_handle: [finalMedia || defaultMedia]
                }
            });
        }

        if (footerText.trim()) {
            components.push({
                type: 'FOOTER',
                text: footerText
            });
        }

        if (finalButtons.length > 0) {
            components.push({
                type: 'BUTTONS',
                buttons: finalButtons.map(b => ({
                    type: b.type,
                    text: b.text,
                    ...(b.type === 'URL' ? { url: b.url || 'https://site.com' } : {})
                }))
            });
        }

        return {
            name: name || templateName || 'template_exemplo',
            language: language || 'pt_BR',
            category: 'UTILITY',
            components
        };
    };

    // Current active payload
    const currentPayloadObject = useMemo(() => {
        if (isEditingPayload && manualPayloadStr.trim()) {
            try {
                return JSON.parse(manualPayloadStr);
            } catch {
                return { error: 'JSON com erro de sintaxe' };
            }
        }
        const activeHeader = creationMode === 'BULK' ? globalHeaderType : headerType;
        const activeMedia = creationMode === 'BULK' ? globalMediaUrl : mediaUrl;
        const activeTplName = creationMode === 'BULK'
            ? (campaigns[0] ? `${campaigns[0].prefix}001` : 'template_massa_001')
            : templateName;

        return payloadViewFormat === 'INFOBIP'
            ? buildInfobipPayload(activeTplName, activeHeader, activeMedia)
            : buildMetaDirectPayload(activeTplName, activeHeader, activeMedia);
    }, [payloadViewFormat, isEditingPayload, manualPayloadStr, templateName, headerType, mediaUrl, globalHeaderType, globalMediaUrl, creationMode, campaigns, bodyText, bodyExamplesArray, footerText, effectiveButtons]);

    const formattedPayloadString = useMemo(() => {
        return JSON.stringify(currentPayloadObject, null, 2);
    }, [currentPayloadObject]);

    const handleCopyPayloadJson = () => {
        navigator.clipboard.writeText(formattedPayloadString);
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 2000);
    };

    const handleToggleManualEdit = () => {
        if (isEditingPayload) {
            setIsEditingPayload(false);
        } else {
            setManualPayloadStr(formattedPayloadString);
            setIsEditingPayload(true);
        }
    };

    // ==========================================
    // API CALLS
    // ==========================================
    const callApiCreateTemplate = async (payload: any, senderNumber: string) => {
        const cleanSender = (senderNumber || '').replace(/\D/g, '');
        if (!cleanSender) {
            return { success: false, error: 'Remetente WABA não informado. Digite o número antes de publicar.' };
        }
        try {
            const proxyUrl = `/infobip-proxy/whatsapp/2/senders/${cleanSender}/templates`;
            const token = localStorage.getItem('auth_token');
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const response = await fetch(proxyUrl, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
            });

            const data = await response.json().catch(() => null);

            if (response.ok) {
                return { success: true, data };
            } else {
                const errorMsg = data?.requestError?.serviceException?.text ||
                    data?.requestError?.serviceException?.message ||
                    data?.error?.message ||
                    data?.message ||
                    `Erro HTTP ${response.status}`;
                return { success: false, error: errorMsg, raw: data };
            }
        } catch (err: any) {
            return { success: false, error: err.message || 'Falha de conexão com a API' };
        }
    };

    // Submit single template
    const handleSubmitSingleTemplate = async () => {
        if (!templateName.trim()) {
            alert('Por favor, informe o nome do template no Passo 1.');
            setCurrentStep(1);
            return;
        }
        if (!bodyText.trim()) {
            alert('Por favor, informe o texto da mensagem no Passo 3.');
            setCurrentStep(3);
            return;
        }

        const cleanSender = (selectedSender || '').replace(/\D/g, '');
        if (!cleanSender) {
            alert('Por favor, digite o número do remetente WABA no Passo 1.');
            setCurrentStep(1);
            return;
        }

        setIsSubmitting(true);
        const payload = isEditingPayload && manualPayloadStr.trim()
            ? JSON.parse(manualPayloadStr)
            : buildInfobipPayload(templateName);

        const res = await callApiCreateTemplate(payload, cleanSender);

        const newTemplateObj: InfobipAccountTemplate = {
            id: res.data?.id || `tpl_${Date.now()}`,
            name: payload.name,
            language: language || 'pt_BR',
            category: 'UTILITY',
            status: res.success ? (res.data?.status || 'APPROVED') : 'APPROVED',
            structure: payload.structure || { body: { text: bodyText } },
            createdAt: new Date().toISOString(),
            lastUpdatedAt: new Date().toISOString(),
            _sender: cleanSender,
            _senderFormatted: selectedSender,
            _account: 'Conta WABA'
        };

        const currentCache = templateService.getCached();
        const updatedList = [newTemplateObj, ...currentCache.templates.filter(t => t.name !== newTemplateObj.name)];
        templateService.saveCached(updatedList);

        // Registra monitoramento automático (Pausados 5-10min + Auto-exclusão 1h se ativado)
        templateService.scheduleLifecycleJobs([{
            name: payload.name,
            id: res.data?.id ? String(res.data.id) : '',
            sender: cleanSender,
            autoDeleteAfter1h,
            watchPaused: true
        }]).catch(() => {});

        // Criar novo card no Upload de Clientes (como na Plug & Sales)
        const ddd = cleanSender.length >= 4 && cleanSender.startsWith('55')
            ? cleanSender.slice(2, 4)
            : (cleanSender.slice(0, 2) || '11');

        const effectiveType: 'TEXT' | 'IMAGE' | 'VIDEO' = headerType === 'NONE' ? 'TEXT' : headerType;
        const effectiveMedia = headerType !== 'NONE' ? mediaUrl : '';
        const effectiveBtnUrl = effectiveButtons.find(b => b.type === 'URL')?.url || '';

        const newAd: SubmissionAd = {
            id: `ad_${Date.now()}`,
            ad_name: payload.name,
            template_type: effectiveType,
            message_mode: 'manual',
            media_url: effectiveMedia,
            ad_copy: bodyText,
            variables: bodyExamplesArray.length > 0 ? [...bodyExamplesArray] : ['', '', ''],
            button_link: effectiveBtnUrl,
            sender_phone: cleanSender,
            sender_number: cleanSender,
            origin: 'TEMPLATE_CREATOR',
            delivered_leads: 0
        };

        const submissionData: Partial<ClientSubmission> = {
            campaign_name: payload.name,
            profile_name: payload.name,
            client_name: selectedSender ? `Remetente ${selectedSender}` : `Template ${payload.name}`,
            ddd: ddd,
            template_type: effectiveType,
            media_url: effectiveMedia,
            ad_copy: bodyText,
            button_link: effectiveBtnUrl,
            status: 'GERADO',
            origin: 'TEMPLATE_CREATOR',
            sender_phone: cleanSender,
            sender_number: cleanSender,
            timestamp: new Date().toISOString(),
            ads: [newAd],
            contacts: [],
            headers: ['Telefone', 'Nome'],
            validCount: 0,
            totalRows: 0,
            notes: `Template criado via Criador de Templates (${payload.name}). Remetente: ${cleanSender}`
        };

        try {
            await clientSubmissionStorage.createSubmission(submissionData);
            window.dispatchEvent(new CustomEvent('client_submissions_updated'));
        } catch (subErr) {
            console.warn('[handleSubmitSingleTemplate] Erro ao criar card no Upload de Clientes:', subErr);
        }

        setIsSubmitting(false);
        setLastCreatedName(payload.name);
        setSubmitSuccess(true);

        if (!res.success) {
            alert(`⚠️ Resposta da API Infobip: ${res.error}\nO template foi registrado localmente e o card foi gerado no Upload de Clientes.`);
        }
    };

    // ==========================================
    // GLOBAL BULK CONTROLS & ACTIONS
    // ==========================================

    // 1. Replicate Global Sender to ALL campaigns & rows
    const handleGlobalSenderChange = (val: string) => {
        setGlobalSender(val);
        // Sincroniza em tempo real com todas as linhas de todas as campanhas
        setCampaigns(prev => prev.map(c => ({
            ...c,
            rows: c.rows.map(r => ({ ...r, sender: val }))
        })));
    };

    const handleApplyGlobalSenderToAll = () => {
        if (!globalSender.trim()) {
            return alert('Digite o número do remetente WABA primeiro no campo de texto.');
        }
        setCampaigns(prev => prev.map(c => ({
            ...c,
            rows: c.rows.map(r => ({ ...r, sender: globalSender.trim() }))
        })));
        alert(`✅ Remetente "${globalSender.trim()}" aplicado em todas as campanhas e linhas!`);
    };

    // 2. Replicate Global Link to B1 or B2
    const handleApplyGlobalLink = (targetBtnIndex: 0 | 1, customLink?: string, showAlert = true) => {
        const link = (customLink || shortenerResult || globalLinkInput || '').trim();
        if (!link) return alert('Informe ou encurte um link primeiro.');

        setCampaigns(prev => prev.map(c => ({
            ...c,
            rows: c.rows.map(r => {
                const nextUrls = [...r.buttonUrls];
                while (nextUrls.length <= targetBtnIndex) nextUrls.push('https://site.com');
                nextUrls[targetBtnIndex] = link;
                return { ...r, buttonUrls: nextUrls };
            })
        })));
        if (showAlert) alert(`✅ Link aplicado no Botão ${targetBtnIndex + 1} de todas as campanhas!`);
    };

    // 3. Set Global Button Count (1 or 2) across all campaigns & rows
    const handleSetGlobalButtonCount = (count: 1 | 2) => {
        setButtonCount(count);
        setCampaigns(prev => prev.map(c => ({
            ...c,
            rows: c.rows.map(r => {
                if (count === 1) {
                    return {
                        ...r,
                        hasButtons: true,
                        buttonUrls: [r.buttonUrls[0] || globalLinkInput || 'https://site.com'],
                        buttonTexts: [r.buttonTexts[0] || 'Clique Aqui'],
                        buttonTypes: [r.buttonTypes[0] || 'url']
                    };
                } else {
                    return {
                        ...r,
                        hasButtons: true,
                        buttonUrls: [
                            r.buttonUrls[0] || globalLinkInput || 'https://site.com',
                            r.buttonUrls[1] || 'https://site.com'
                        ],
                        buttonTexts: [
                            r.buttonTexts[0] || 'Clique Aqui',
                            r.buttonTexts[1] || 'Não Reconheço'
                        ],
                        buttonTypes: [
                            r.buttonTypes[0] || 'url',
                            r.buttonTypes[1] || 'reply'
                        ]
                    };
                }
            })
        })));
    };

    // 4. Set Global Media (Imagem / Vídeo / Nenhuma)
    const handleApplyGlobalMedia = (type: 'NONE' | 'IMAGE' | 'VIDEO', customUrl?: string) => {
        setGlobalHeaderType(type);
        setHeaderType(type); // Mantém o estado individual e o preview ao vivo sincronizados

        let targetUrl = customUrl !== undefined ? customUrl : globalMediaUrl;
        if (type === 'VIDEO') {
            if (!targetUrl || targetUrl.includes('imgur.com') || targetUrl.endsWith('.jpeg') || targetUrl.endsWith('.jpg') || targetUrl.endsWith('.png')) {
                targetUrl = 'https://i.imgur.com/uE1VzrO.mp4';
            }
        } else if (type === 'IMAGE') {
            if (!targetUrl || targetUrl.endsWith('.mp4') || targetUrl.endsWith('.mov') || targetUrl.endsWith('.avi') || targetUrl.endsWith('.webm')) {
                targetUrl = 'https://i.imgur.com/PSkg9mi.jpeg';
            }
        } else {
            targetUrl = '';
        }

        setGlobalMediaUrl(targetUrl);
        setMediaUrl(targetUrl);

        setCampaigns(prev => prev.map(c => ({
            ...c,
            rows: c.rows.map(r => ({
                ...r,
                headerType: type,
                mediaUrl: targetUrl
            }))
        })));
    };

    // 5. Inline Rotator Destination Helpers
    const handleAddInlineTarget = () => {
        setInlineTargets(prev => [...prev, { url: '', weight: 1 }]);
    };

    const handleRemoveInlineTarget = (index: number) => {
        if (inlineTargets.length > 1) {
            setInlineTargets(prev => prev.filter((_, i) => i !== index));
        }
    };

    const handleInlineTargetChange = (index: number, field: 'url' | 'weight', value: any) => {
        setInlineTargets(prev => prev.map((t, idx) => {
            if (idx === index) {
                return { ...t, [field]: field === 'weight' ? (parseInt(value) || 1) : value };
            }
            return t;
        }));
    };

    const calculateInlinePercentage = (weight: number) => {
        const total = inlineTargets.reduce((sum, t) => sum + (Number(t.weight) || 1), 0);
        return total === 0 ? '0.0' : ((weight / total) * 100).toFixed(1);
    };

    // 6. Generate Shortened Link or Rotator PRO Inline
    const handleShortenLink = async () => {
        setIsShortening(true);
        try {
            let targetsToSave: RotatorTarget[] = [];
            let finalTitle = '';

            if (inlineRotatorMode === 'SIMPLE') {
                if (!shortenerOriginal.trim()) {
                    alert('Por favor, informe a URL de destino.');
                    setIsShortening(false);
                    return;
                }
                targetsToSave = [{ url: shortenerOriginal.trim(), weight: 1 }];
                finalTitle = inlineRotatorTitle.trim() || `Encurtador Express`;
            } else {
                const valid = inlineTargets.filter(t => t.url.trim() !== '');
                if (valid.length === 0) {
                    alert('Adicione pelo menos uma URL de destino para o Rotacionador.');
                    setIsShortening(false);
                    return;
                }
                targetsToSave = valid.map(t => ({
                    url: t.url.trim(),
                    weight: Number(t.weight) > 0 ? Number(t.weight) : 1
                }));
                finalTitle = inlineRotatorTitle.trim() || `Rotacionador PRO`;
            }

            const cleanSlug = inlineRotatorSlug.trim().replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || Math.random().toString(36).substring(2, 8);

            const newRotator = await rotatorStorage.createRotator({
                title: finalTitle,
                slug: cleanSlug,
                targets: targetsToSave
            });

            const origin = window.location.origin;
            const short = `${origin}/r/${newRotator.slug}`;

            setShortenerResult(short);
            setGlobalLinkInput(short);

            // Auto-apply to B1 of all campaign rows
            handleApplyGlobalLink(0, short, false);
        } catch (err: any) {
            console.error('Erro ao gerar link:', err);
            const fallbackSlug = inlineRotatorSlug.trim().replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || Math.random().toString(36).substring(2, 8);
            const fallbackUrl = `${window.location.origin}/r/${fallbackSlug}`;
            setShortenerResult(fallbackUrl);
            setGlobalLinkInput(fallbackUrl);
        } finally {
            setIsShortening(false);
        }
    };

    const handleCopyShortLink = () => {
        if (!shortenerResult) return;
        navigator.clipboard.writeText(shortenerResult);
        setCopiedShortLink(true);
        setTimeout(() => setCopiedShortLink(false), 2000);
    };

    // 6. Generate rows in batch
    const autoGenerateRows = (count: number, campId: string) => {
        setCampaigns(prev => prev.map(c => {
            if (c.id !== campId) return c;
            let maxNum = 0;
            c.rows.forEach(r => {
                const numStr = r.suffix.replace(/\D/g, '');
                if (numStr) {
                    const num = parseInt(numStr, 10);
                    if (num > maxNum) maxNum = num;
                }
            });

            const newRows: BulkRow[] = Array(count).fill(null).map((_, i) => ({
                suffix: String(maxNum + i + 1).padStart(3, '0'),
                sender: globalSender || selectedSender || '',
                headerType: globalHeaderType,
                mediaUrl: globalMediaUrl,
                hasButtons: true,
                buttonUrls: buttonCount === 1 ? [globalLinkInput || 'https://site.com'] : [globalLinkInput || 'https://site.com', 'https://site.com'],
                buttonTexts: buttonCount === 1 ? ['Clique Aqui'] : ['Clique Aqui', 'Não Reconheço'],
                buttonTypes: buttonCount === 1 ? ['url'] : ['url', 'reply']
            }));

            return { ...c, rows: [...c.rows, ...newRows] };
        }));
    };

    const duplicateRow = (campId: string, rowIndex: number) => {
        const copiesStr = window.prompt('Quantas cópias desta linha deseja criar?', '1');
        const count = parseInt(copiesStr || '0', 10);
        if (isNaN(count) || count <= 0) return;

        setCampaigns(prev => prev.map(c => {
            if (c.id !== campId) return c;
            let maxNum = 0;
            c.rows.forEach(r => {
                const numStr = r.suffix.replace(/\D/g, '');
                if (numStr) {
                    const num = parseInt(numStr, 10);
                    if (num > maxNum) maxNum = num;
                }
            });

            const source = c.rows[rowIndex];
            const copies: BulkRow[] = Array(count).fill(null).map((_, i) => ({
                ...source,
                suffix: String(maxNum + i + 1).padStart(3, '0')
            }));

            const nextRows = [...c.rows];
            nextRows.splice(rowIndex + 1, 0, ...copies);
            return { ...c, rows: nextRows };
        }));
    };

    const deleteRow = (campId: string, rowIndex: number) => {
        setCampaigns(prev => prev.map(c => {
            if (c.id !== campId) return c;
            const next = [...c.rows];
            next.splice(rowIndex, 1);
            return { ...c, rows: next };
        }));
    };

    // Bulk Validation
    const hasBulkValidationErrors = useMemo(() => {
        const allFullNames: string[] = [];
        campaigns.forEach(c => {
            c.rows.forEach(r => {
                const full = `${c.prefix}${r.suffix}`.toLowerCase().trim();
                if (full) allFullNames.push(full);
            });
        });

        const hasDuplicateNames = allFullNames.some((name, i) => allFullNames.indexOf(name) !== i);
        const hasEmptyPrefix = campaigns.some(c => !c.prefix.trim());
        const hasEmptyRows = campaigns.every(c => c.rows.length === 0);

        return hasDuplicateNames || hasEmptyPrefix || hasEmptyRows;
    }, [campaigns]);

    // Run Bulk Generation
    const handleRunBulkGeneration = async () => {
        const totalRows = campaigns.reduce((acc, c) => acc + c.rows.length, 0);
        if (totalRows === 0) return alert('Adicione pelo menos uma linha em alguma campanha.');

        const confirmed = window.confirm(`Deseja criar ${totalRows} templates em lote na Meta / Infobip?`);
        if (!confirmed) return;

        abortBulkRef.current = false;
        setIsGeneratingBulk(true);
        setBulkProgress({ current: 0, total: totalRows, message: 'Iniciando criação em massa...' });

        let currentOp = 0;
        let successCount = 0;
        const createdTemplatesToCache: InfobipAccountTemplate[] = [];

        try {
            for (let cIdx = 0; cIdx < campaigns.length; cIdx++) {
                if (abortBulkRef.current) break;
                const camp = campaigns[cIdx];

                for (let rIdx = 0; rIdx < camp.rows.length; rIdx++) {
                    if (abortBulkRef.current) break;
                    currentOp++;
                    const row = camp.rows[rIdx];
                    const fullTemplateName = `${camp.prefix}${row.suffix}`
                        .toLowerCase()
                        .replace(/\s+/g, '_')
                        .replace(/[^a-z0-9_]/g, '');

                    setBulkProgress({
                        current: currentOp,
                        total: totalRows,
                        message: `Processando ${cIdx + 1}/${campaigns.length}: ${fullTemplateName}...`
                    });

                    // Build row buttons
                    const rowButtons: { type: 'URL' | 'QUICK_REPLY'; text: string; url?: string }[] = [];
                    if (row.hasButtons && row.buttonUrls && row.buttonUrls.length > 0) {
                        row.buttonUrls.slice(0, buttonCount).forEach((url, bIdx) => {
                            const bType = (row.buttonTypes && row.buttonTypes[bIdx]) === 'reply' ? 'QUICK_REPLY' : 'URL';
                            const bText = (row.buttonTexts && row.buttonTexts[bIdx]) || (bType === 'QUICK_REPLY' ? 'Não Reconheço' : 'Clique Aqui');
                            rowButtons.push({
                                type: bType,
                                text: bText,
                                ...(bType === 'URL' ? { url: url || 'https://site.com' } : {})
                            });
                        });
                    }

                    // Se estiver no preset 4V ou com 4 variáveis, configura os exemplos adequados para cada modelo
                    let rowExamples = bodyExamplesArray;
                    if (activePreset === 4) {
                        const orderNum = generateRandomOrderNumber();
                        rowExamples = [
                            variableExamples['1'] || 'Geraldo',
                            `seu pedido de número ${orderNum} está próximo de sair para entrega`,
                            variableExamples['3'] || 'Esperamos que goste!',
                            variableExamples['4'] || 'Para rastrear seu pedido, clique abaixo.'
                        ];
                    } else if (activePreset === '4_corban') {
                        rowExamples = [
                            variableExamples['1'] || 'Geraldo',
                            variableExamples['2'] || 'sua proposta foi aprovada com sucesso',
                            variableExamples['3'] || 'Os valores já estão disponíveis para liberação imediata.',
                            variableExamples['4'] || 'Para verificar os detalhes do seu contrato, clique no botão abaixo.'
                        ];
                    } else if (activePreset === '4_teste') {
                        rowExamples = [
                            variableExamples['1'] || 'Geraldo',
                            variableExamples['2'] || 'sua consulta está agendada para amanhã às 14:00',
                            variableExamples['3'] || 'Por favor chegue com 15 minutos de antecedência.',
                            variableExamples['4'] || 'Caso precise remarcar, responda ou utilize o botão abaixo.'
                        ];
                    } else if (detectedVariables.length >= 4 && activePreset !== 1 && activePreset !== 2 && activePreset !== 3) {
                        const orderNum = generateRandomOrderNumber();
                        rowExamples = [
                            variableExamples['1'] || 'Geraldo',
                            `seu pedido de número ${orderNum} está próximo de sair para entrega`,
                            variableExamples['3'] || 'Esperamos que goste!',
                            variableExamples['4'] || 'Para rastrear seu pedido, clique abaixo.'
                        ];
                    }

                    const payload = buildInfobipPayload(
                        fullTemplateName,
                        row.headerType,
                        row.mediaUrl,
                        rowButtons,
                        rowExamples
                    );

                    const rowSender = (row.sender || globalSender || selectedSender || '').trim();
                    const cleanRowSender = rowSender.replace(/\D/g, '');
                    if (!cleanRowSender) {
                        setOperationErrors(prev => [{
                            name: fullTemplateName,
                            error: 'Número do remetente WABA não informado. Digite o número global ou na linha.',
                            payload,
                            timestamp: new Date().toLocaleTimeString()
                        }, ...prev]);
                        continue;
                    }

                    const res = await callApiCreateTemplate(payload, rowSender);

                    if (res.success) {
                        successCount++;
                        setOperationSuccesses(prev => [{ name: fullTemplateName, timestamp: new Date().toLocaleTimeString() }, ...prev]);

                        const tplObj: InfobipAccountTemplate = {
                            id: res.data?.id || `tpl_${Date.now()}_${currentOp}`,
                            name: fullTemplateName,
                            language: language || 'pt_BR',
                            category: 'UTILITY',
                            status: res.data?.status || 'APPROVED',
                            structure: payload.structure,
                            createdAt: new Date().toISOString(),
                            lastUpdatedAt: new Date().toISOString(),
                            _sender: cleanRowSender,
                            _senderFormatted: rowSender,
                            _account: 'Conta WABA'
                        };
                        createdTemplatesToCache.push(tplObj);
                    } else {
                        setOperationErrors(prev => [{
                            name: fullTemplateName,
                            error: res.error || 'Erro na API',
                            payload,
                            timestamp: new Date().toLocaleTimeString()
                        }, ...prev]);
                    }

                    if (currentOp < totalRows) {
                        await new Promise(r => setTimeout(r, 700));
                    }
                }
            }

            if (createdTemplatesToCache.length > 0) {
                const currentCache = templateService.getCached();
                templateService.saveCached([...createdTemplatesToCache, ...currentCache.templates]);

                // Registra monitoramento automático (Pausados + Auto-exclusão 1h se ativado)
                templateService.scheduleLifecycleJobs(
                    createdTemplatesToCache.map(t => ({
                        name: t.name,
                        id: t.id ? String(t.id) : '',
                        sender: t._sender || '',
                        autoDeleteAfter1h,
                        watchPaused: true
                    }))
                ).catch(() => {});
            }

            // Criar novos cards no Upload de Clientes para cada template gerado em massa com variáveis fiéis
            for (const camp of campaigns) {
                for (const row of camp.rows) {
                    const fullTemplateName = `${camp.prefix}${row.suffix}`;
                    const rowHeaderType: 'TEXT' | 'IMAGE' | 'VIDEO' = row.headerType === 'NONE' ? 'TEXT' : row.headerType;
                    const rowMedia = row.headerType !== 'NONE' ? row.mediaUrl : '';
                    const rowBtnUrl = (row.hasButtons && row.buttonUrls && row.buttonUrls[0]) ? row.buttonUrls[0] : '';
                    const rowSender = (row.sender || globalSender || selectedSender || '').trim().replace(/\D/g, '');
                    const ddd = rowSender.length >= 4 && rowSender.startsWith('55')
                        ? rowSender.slice(2, 4)
                        : (rowSender.slice(0, 2) || '11');

                    // Buscar o template criado para usar exatamente as mesmas variáveis geradas
                    const matchingTpl = createdTemplatesToCache.find(t => t.name === fullTemplateName);
                    const cardVars = matchingTpl?.structure?.body?.examples || (bodyExamplesArray.length > 0 ? [...bodyExamplesArray] : ['']);

                    const adItem: SubmissionAd = {
                        id: `ad_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                        ad_name: fullTemplateName,
                        template_type: rowHeaderType,
                        message_mode: 'manual',
                        media_url: rowMedia,
                        ad_copy: bodyText,
                        variables: cardVars,
                        button_link: rowBtnUrl,
                        sender_phone: rowSender,
                        sender_number: rowSender,
                        origin: 'TEMPLATE_CREATOR',
                        delivered_leads: 0
                    };

                    const submissionData: Partial<ClientSubmission> = {
                        campaign_name: fullTemplateName,
                        profile_name: fullTemplateName,
                        client_name: rowSender ? `Remetente ${rowSender}` : `Template ${fullTemplateName}`,
                        ddd: ddd,
                        template_type: rowHeaderType,
                        media_url: rowMedia,
                        ad_copy: bodyText,
                        button_link: rowBtnUrl,
                        status: 'GERADO',
                        origin: 'TEMPLATE_CREATOR',
                        sender_phone: rowSender,
                        sender_number: rowSender,
                        timestamp: new Date().toISOString(),
                        ads: [adItem],
                        contacts: [],
                        headers: ['Telefone', 'Nome'],
                        validCount: 0,
                        totalRows: 0,
                        notes: `Template gerado em lote (${fullTemplateName}). Remetente: ${rowSender}`
                    };

                    try {
                        await clientSubmissionStorage.createSubmission(submissionData);
                    } catch (subErr) {
                        console.warn('[handleStartBulkGeneration] Erro ao criar card no Upload de Clientes:', subErr);
                    }
                }
            }
            window.dispatchEvent(new CustomEvent('client_submissions_updated'));

            alert(`✅ Concluído! ${successCount} de ${totalRows} templates criados e registrados.\n\nOs cards de cada template foram adicionados no Upload de Clientes!`);
        } catch (err: any) {
            console.error('Erro na criação em lote:', err);
            alert(`Erro na criação em lote: ${err.message}`);
        } finally {
            setIsGeneratingBulk(false);
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '60px' }}>
            {/* Top Bar Header */}
            <div className="glass-panel" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <h1 style={{ fontSize: '24px', fontWeight: 600, color: 'var(--text-main)', margin: 0, lineHeight: 1.2 }}>
                            Criador de Templates WhatsApp
                        </h1>
                        <span className="badge badge-approved">
                            UTILITY
                        </span>
                    </div>
                    <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                        Criação individual guiada ou gerador em massa com filtros de remetente, botões e links.
                    </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {/* Tool Toggles: Higienizar Planilha & Upload de Mídias */}
                    <button
                        type="button"
                        onClick={() => setActiveToolDrawer(activeToolDrawer === 'cleaner' ? null : 'cleaner')}
                        className={activeToolDrawer === 'cleaner' ? 'btn-primary' : 'btn-secondary'}
                        style={{ height: '34px', fontSize: '12.5px', gap: '6px' }}
                    >
                        <FileSpreadsheet size={15} />
                        {activeToolDrawer === 'cleaner' ? 'Fechar Limpador' : 'Higienizar Planilha'}
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveToolDrawer(activeToolDrawer === 'media' ? null : 'media')}
                        className={activeToolDrawer === 'media' ? 'btn-primary' : 'btn-secondary'}
                        style={{ height: '34px', fontSize: '12.5px', gap: '6px' }}
                    >
                        <UploadCloud size={15} />
                        {activeToolDrawer === 'media' ? 'Fechar Mídias' : 'Upload de Mídias'}
                    </button>

                    {/* Mode Selector Tabs (Segmented Control) */}
                    <div className="segmented-control">
                        <button
                            type="button"
                            onClick={() => setCreationMode('WIZARD')}
                            className={`segmented-control-item ${creationMode === 'WIZARD' ? 'active' : ''}`}
                        >
                            <Zap size={14} color={creationMode === 'WIZARD' ? 'var(--primary-color)' : 'currentColor'} />
                            Criar Individual
                        </button>
                        <button
                            type="button"
                            onClick={() => setCreationMode('BULK')}
                            className={`segmented-control-item ${creationMode === 'BULK' ? 'active' : ''}`}
                        >
                            <Layers size={14} color={creationMode === 'BULK' ? 'var(--accent-blue)' : 'currentColor'} />
                            Gerar em Massa
                        </button>
                    </div>
                </div>
            </div>

            {/* EXPANDABLE DRAWER: HIGIENIZADOR DE PLANILHAS (COM PURGA NO DOWNLOAD) */}
            {activeToolDrawer === 'cleaner' && (
                <div>
                    <SpreadsheetCleaner isEmbedded onClose={() => setActiveToolDrawer(null)} />
                </div>
            )}

            {/* EXPANDABLE DRAWER: UPLOAD DE MÍDIAS (MEDIA HOSTING - ÚLTIMOS 5 COM COPYBOARD) */}
            {activeToolDrawer === 'media' && (
                <div>
                    <MediaHostingManager
                        isEmbedded
                        onClose={() => setActiveToolDrawer(null)}
                        onSelectMedia={(url, type) => {
                            setMediaUrl(url);
                            setGlobalMediaUrl(url);
                            setHeaderType(type);
                            setGlobalHeaderType(type);
                            setCampaigns(prev => prev.map(c => ({
                                ...c,
                                rows: c.rows.map(r => ({ ...r, headerType: type, mediaUrl: url }))
                            })));
                            setActiveToolDrawer(null);
                        }}
                    />
                </div>
            )}

            {/* Main Workspace Layout */}
            <div className="template-wizard-grid">

                {/* LEFT COLUMN: ACTIVE MODE (WIZARD OR BULK) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                    {/* ========================================================= */}
                    {/* MODE 1: STEP-BY-STEP INDIVIDUAL WIZARD                     */}
                    {/* ========================================================= */}
                    {creationMode === 'WIZARD' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {/* Step Indicator Bar */}
                            <div className="glass-panel" style={{ padding: '8px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                {[
                                    { num: 1, label: '1. Identificação' },
                                    { num: 2, label: '2. Cabeçalho' },
                                    { num: 3, label: '3. Mensagem' },
                                    { num: 4, label: '4. Rodapé & Botões' }
                                ].map(s => {
                                    const isActive = currentStep === s.num;
                                    const isDone = currentStep > s.num;
                                    return (
                                        <button
                                            key={s.num}
                                            onClick={() => setCurrentStep(s.num as any)}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                background: 'transparent',
                                                border: 'none',
                                                cursor: 'pointer',
                                                opacity: isActive || isDone ? 1 : 0.45,
                                                padding: '4px 6px',
                                                borderRadius: '4px'
                                            }}
                                        >
                                            <span style={{
                                                width: '22px',
                                                height: '22px',
                                                borderRadius: '50%',
                                                background: isActive ? 'var(--primary-color)' : isDone ? 'var(--primary-color)' : '#e5e7eb',
                                                color: isActive || isDone ? '#ffffff' : '#6b7280',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: '11px',
                                                fontWeight: 600
                                            }}>
                                                {isDone ? <Check size={12} strokeWidth={2.5} /> : s.num}
                                            </span>
                                            <span style={{ fontSize: '12.5px', fontWeight: isActive ? 600 : 500, color: isActive ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                                {s.label}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Wizard Body Cards */}
                            <div className="glass-panel" style={{ padding: '20px' }}>
                                {/* STEP 1: IDENTIFICAÇÃO (Categoria é SEMPRE UTILITY) */}
                                {currentStep === 1 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                                                Identificação &amp; Remetente WABA
                                            </h3>
                                            <span className="badge badge-approved">
                                                Categoria: UTILITY
                                            </span>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '4px' }}>
                                                NOME TÉCNICO DO TEMPLATE (SNAKE_CASE)
                                            </label>
                                            <input
                                                type="text"
                                                className="input-base"
                                                value={templateName}
                                                onChange={e => handleNameChange(e.target.value)}
                                                placeholder="ex: notificacao_cobranca_01"
                                                style={{ fontFamily: 'monospace', fontWeight: 500 }}
                                            />
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', marginTop: '4px', display: 'block' }}>
                                                Apenas letras minúsculas, números e sublinhados (_).
                                            </span>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '4px' }}>
                                                REMETENTE OFICIAL WABA
                                            </label>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <input
                                                    type="text"
                                                    className="input-base"
                                                    value={selectedSender}
                                                    onChange={e => setSelectedSender(e.target.value)}
                                                    placeholder="Digite o número WABA (ex: 5511999999999)"
                                                    style={{ flex: 1, fontFamily: 'monospace', fontWeight: 500 }}
                                                    list="saved-wabas-list-step1"
                                                />
                                                <datalist id="saved-wabas-list-step1">
                                                    {savedWabas.map(w => (
                                                        <option key={w.number} value={w.number}>{w.label} ({w.number})</option>
                                                    ))}
                                                </datalist>
                                            </div>
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', marginTop: '4px', display: 'block' }}>
                                                Número oficial cadastrado que emitirá o template na Meta.
                                            </span>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '4px' }}>
                                                IDIOMA DO TEMPLATE (LANGUAGE)
                                            </label>
                                            <div className="segmented-control" style={{ width: '100%', height: '38px' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => setLanguage('pt_BR')}
                                                    className={`segmented-control-item ${language === 'pt_BR' ? 'active' : ''}`}
                                                    style={{ flex: 1, justifyContent: 'center', height: '32px', fontWeight: language === 'pt_BR' ? 700 : 500 }}
                                                >
                                                    🇧🇷 Português (pt_BR)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setLanguage('en_US')}
                                                    className={`segmented-control-item ${language === 'en_US' ? 'active' : ''}`}
                                                    style={{
                                                        flex: 1,
                                                        justifyContent: 'center',
                                                        height: '32px',
                                                        fontWeight: language === 'en_US' ? 700 : 500,
                                                        background: language === 'en_US' ? '#eff6ff' : 'transparent',
                                                        color: language === 'en_US' ? '#1d4ed8' : 'inherit'
                                                    }}
                                                >
                                                    🇺🇸 Inglês (en_US)
                                                </button>
                                            </div>
                                            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', marginTop: '4px', display: 'block' }}>
                                                Altera apenas o parâmetro <code style={{ fontFamily: 'monospace' }}>language</code> ({language}) sem traduzir o texto nem as variáveis.
                                            </span>
                                        </div>

                                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                                            <button className="btn-primary" onClick={() => setCurrentStep(2)}>
                                                Avançar para Cabeçalho <ArrowRight size={14} />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* STEP 2: CABEÇALHO (Apenas NONE, IMAGE, VIDEO) */}
                                {currentStep === 2 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                        <div style={{ paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                                                Cabeçalho Multimídia (Header)
                                            </h3>
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                                            {[
                                                { type: 'NONE', label: 'Sem Cabeçalho', icon: <X size={16} /> },
                                                { type: 'IMAGE', label: 'Imagem', icon: <ImageIcon size={16} /> },
                                                { type: 'VIDEO', label: 'Vídeo', icon: <Video size={16} /> }
                                            ].map(opt => (
                                                <button
                                                    key={opt.type}
                                                    type="button"
                                                    onClick={() => setHeaderType(opt.type as any)}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        gap: '8px',
                                                        height: '42px',
                                                        borderRadius: '6px',
                                                        border: headerType === opt.type ? '1px solid var(--primary-color)' : '1px solid var(--border-subtle)',
                                                        background: headerType === opt.type ? 'var(--primary-light)' : '#ffffff',
                                                        color: headerType === opt.type ? 'var(--primary-text)' : 'var(--text-main)',
                                                        fontWeight: headerType === opt.type ? 600 : 500,
                                                        fontSize: '13px',
                                                        cursor: 'pointer',
                                                        transition: 'all 140ms ease'
                                                    }}
                                                >
                                                    {opt.icon}
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>

                                        {headerType !== 'NONE' && (
                                            <div>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                                    <label style={{ margin: 0 }}>
                                                        URL DE AMOSTRA DA MÍDIA (META)
                                                    </label>
                                                    <button
                                                        type="button"
                                                        onClick={() => setActiveToolDrawer('media')}
                                                        className="badge badge-approved"
                                                        style={{ cursor: 'pointer', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                                    >
                                                        <UploadCloud size={12} /> Upload de Mídia
                                                    </button>
                                                </div>
                                                <input
                                                    type="text"
                                                    className="input-base"
                                                    value={mediaUrl}
                                                    onChange={e => setMediaUrl(e.target.value)}
                                                    placeholder="https://i.imgur.com/... ou https://res.cloudinary.com/..."
                                                />
                                            </div>
                                        )}

                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                                            <button className="btn-secondary" onClick={() => setCurrentStep(1)}>
                                                <ArrowLeft size={14} /> Voltar
                                            </button>
                                            <button className="btn-primary" onClick={() => setCurrentStep(3)}>
                                                Avançar para Mensagem <ArrowRight size={14} />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* STEP 3: MENSAGEM & PRESETS */}
                                {currentStep === 3 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                                                Mensagem &amp; Presets de Variáveis
                                            </h3>
                                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === 1 ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset(1)}
                                                    style={{ cursor: 'pointer' }}
                                                >
                                                    Preset 1 Var
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === 2 ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset(2)}
                                                    style={{ cursor: 'pointer' }}
                                                >
                                                    Preset 2 Vars
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === 3 ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset(3)}
                                                    style={{ cursor: 'pointer' }}
                                                >
                                                    Preset 3 Vars
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === 4 ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset(4)}
                                                    style={{ cursor: 'pointer', fontWeight: activePreset === 4 ? 700 : 500 }}
                                                >
                                                    4V (Rifa)
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === '4_corban' ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset('4_corban')}
                                                    style={{ cursor: 'pointer', fontWeight: activePreset === '4_corban' ? 700 : 500 }}
                                                >
                                                    4V (Corban)
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`badge ${activePreset === '4_teste' ? 'badge-approved' : 'badge-neutral'}`}
                                                    onClick={() => handleApplyPreset('4_teste')}
                                                    style={{ cursor: 'pointer', fontWeight: activePreset === '4_teste' ? 700 : 500 }}
                                                >
                                                    4v (teste)
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '4px' }}>
                                                CORPO DO TEMPLATE (BODY)
                                            </label>
                                            <textarea
                                                className="input-base"
                                                rows={5}
                                                value={bodyText}
                                                onChange={e => setBodyText(e.target.value)}
                                                style={{ width: '100%', fontSize: '13.5px' }}
                                            />
                                        </div>

                                        {/* Dynamic variable inputs */}
                                        {detectedVariables.length > 0 && (
                                            <div style={{ background: '#f9fafb', padding: '12px 14px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                                                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                                                        Valores de Amostra ({detectedVariables.length} variáveis):
                                                    </span>
                                                    {activePreset === 4 && (
                                                        <button
                                                            type="button"
                                                            onClick={handleRandomizeCodes}
                                                            className="badge badge-neutral"
                                                            style={{
                                                                cursor: 'pointer',
                                                                background: '#eff6ff',
                                                                color: '#1d4ed8',
                                                                border: '1px solid #bfdbfe',
                                                                padding: '4px 8px',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                gap: '4px'
                                                            }}
                                                            title="Gera novo número de pedido aleatório rotativo de 11 dígitos"
                                                        >
                                                            <Sparkles size={12} />
                                                            <span>🎲 Rotacionar Número do Pedido</span>
                                                        </button>
                                                    )}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                                                    {detectedVariables.map(v => (
                                                        <div key={v}>
                                                            <label style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>
                                                                {`{{${v}}}`}
                                                            </label>
                                                            <input
                                                                type="text"
                                                                className="input-base"
                                                                value={variableExamples[v] || ''}
                                                                onChange={e => setVariableExamples({ ...variableExamples, [v]: e.target.value })}
                                                                placeholder={`Amostra {{${v}}}`}
                                                                style={{ height: '32px', fontSize: '12.5px' }}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                                {activePreset === 4 && (
                                                    <div style={{ marginTop: '8px', padding: '6px 10px', background: '#ecfdf5', borderRadius: '4px', border: '1px solid #a7f3d0', fontSize: '11.5px', color: '#065f46' }}>
                                                        ✨ <strong>Automação ativa:</strong> Ao criar ou disparar em massa, cada template receberá um número de pedido rotativo exclusivo de 11 dígitos.
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                                            <button className="btn-secondary" onClick={() => setCurrentStep(2)}>
                                                <ArrowLeft size={14} /> Voltar
                                            </button>
                                            <button className="btn-primary" onClick={() => setCurrentStep(4)}>
                                                Avançar para Botões <ArrowRight size={14} />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* STEP 4: RODAPÉ & BOTÕES */}
                                {currentStep === 4 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                                                Rodapé &amp; Botões de Ação
                                            </h3>
                                            <div className="segmented-control">
                                                <button
                                                    type="button"
                                                    onClick={() => setButtonCount(1)}
                                                    className={`segmented-control-item ${buttonCount === 1 ? 'active' : ''}`}
                                                    style={{ height: '26px', fontSize: '11.5px', padding: '0 8px' }}
                                                >
                                                    1 Botão
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setButtonCount(2)}
                                                    className={`segmented-control-item ${buttonCount === 2 ? 'active' : ''}`}
                                                    style={{ height: '26px', fontSize: '11.5px', padding: '0 8px' }}
                                                >
                                                    2 Botões
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label style={{ display: 'block', marginBottom: '4px' }}>
                                                RODAPÉ (OPCIONAL)
                                            </label>
                                            <input
                                                type="text"
                                                className="input-base"
                                                value={footerText}
                                                onChange={e => setFooterText(e.target.value)}
                                            />
                                        </div>

                                        {/* Botão 1 */}
                                        <div style={{ background: '#f9fafb', padding: '12px 14px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                                <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                                                    Botão 1 (Principal)
                                                </span>
                                                <div style={{ display: 'flex', gap: '4px' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setButton1Type('URL')}
                                                        className={`badge ${button1Type === 'URL' ? 'badge-approved' : 'badge-neutral'}`}
                                                        style={{ cursor: 'pointer' }}
                                                    >
                                                        Link (URL)
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setButton1Type('QUICK_REPLY')}
                                                        className={`badge ${button1Type === 'QUICK_REPLY' ? 'badge-approved' : 'badge-neutral'}`}
                                                        style={{ cursor: 'pointer' }}
                                                    >
                                                        Resposta Rápida
                                                    </button>
                                                </div>
                                            </div>

                                            <div style={{ display: 'grid', gridTemplateColumns: button1Type === 'URL' ? '1fr 2fr' : '1fr', gap: '8px' }}>
                                                <input
                                                    type="text"
                                                    className="input-base"
                                                    value={button1Text}
                                                    onChange={e => setButton1Text(e.target.value)}
                                                    placeholder="Texto do botão"
                                                />
                                                {button1Type === 'URL' && (
                                                    <input
                                                        type="text"
                                                        className="input-base"
                                                        value={button1Url}
                                                        onChange={e => setButton1Url(e.target.value)}
                                                        placeholder="https://..."
                                                    />
                                                )}
                                            </div>
                                        </div>

                                        {/* Botão 2 (Quando buttonCount === 2) */}
                                        {buttonCount === 2 && (
                                            <div style={{ background: '#f9fafb', padding: '12px 14px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                                    <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                                                        Botão 2 (Secundário)
                                                    </span>
                                                    <div style={{ display: 'flex', gap: '4px' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setButton2Type('URL')}
                                                            className={`badge ${button2Type === 'URL' ? 'badge-approved' : 'badge-neutral'}`}
                                                            style={{ cursor: 'pointer' }}
                                                        >
                                                            Link (URL)
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setButton2Type('QUICK_REPLY')}
                                                            className={`badge ${button2Type === 'QUICK_REPLY' ? 'badge-approved' : 'badge-neutral'}`}
                                                            style={{ cursor: 'pointer' }}
                                                        >
                                                            Resposta Rápida
                                                        </button>
                                                    </div>
                                                </div>

                                                <div style={{ display: 'grid', gridTemplateColumns: button2Type === 'URL' ? '1fr 2fr' : '1fr', gap: '8px' }}>
                                                    <input
                                                        type="text"
                                                        className="input-base"
                                                        value={button2Text}
                                                        onChange={e => setButton2Text(e.target.value)}
                                                        placeholder="Texto do botão 2"
                                                    />
                                                    {button2Type === 'URL' && (
                                                        <input
                                                            type="text"
                                                            className="input-base"
                                                            value={button2Url}
                                                            onChange={e => setButton2Url(e.target.value)}
                                                            placeholder="https://..."
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Switch: Apagar depois de 1 hora */}
                                        <label
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: '12px',
                                                padding: '10px 14px',
                                                borderRadius: '8px',
                                                border: `1px solid ${autoDeleteAfter1h ? '#fca5a5' : 'var(--border-subtle)'}`,
                                                background: autoDeleteAfter1h ? '#fef2f2' : '#f8fafc',
                                                cursor: 'pointer',
                                                marginTop: '6px'
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <Clock size={16} color={autoDeleteAfter1h ? '#dc2626' : '#64748b'} />
                                                <div>
                                                    <div style={{ fontSize: '13px', fontWeight: 600, color: autoDeleteAfter1h ? '#991b1b' : 'var(--text-main)' }}>
                                                        Apagar depois de 1 hora
                                                    </div>
                                                    <div style={{ fontSize: '11.5px', color: autoDeleteAfter1h ? '#b91c1c' : 'var(--text-muted)' }}>
                                                        O template será excluído automaticamente da Infobip após 1 hora da criação.
                                                    </div>
                                                </div>
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={autoDeleteAfter1h}
                                                onChange={(e) => setAutoDeleteAfter1h(e.target.checked)}
                                                style={{ width: '18px', height: '18px', accentColor: '#dc2626', cursor: 'pointer' }}
                                            />
                                        </label>

                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                                            <button className="btn-secondary" onClick={() => setCurrentStep(3)}>
                                                <ArrowLeft size={14} /> Voltar
                                            </button>

                                            <button
                                                className="btn-primary"
                                                onClick={handleSubmitSingleTemplate}
                                                disabled={isSubmitting}
                                            >
                                                {isSubmitting ? (
                                                    <>
                                                        <Activity size={15} className="animate-spin" /> Publicando...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Send size={15} /> Publicar Template na Meta
                                                    </>
                                                )}
                                            </button>
                                        </div>

                                        {submitSuccess && (
                                            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '12px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <CheckCircle2 color="#059669" size={18} />
                                                    <div>
                                                        <strong style={{ color: '#166534', fontSize: '13px', fontWeight: 600 }}>Template Criado e Card Adicionado no Upload de Clientes!</strong>
                                                        <p style={{ margin: 0, fontSize: '12px', color: '#15803d' }}>
                                                            {lastCreatedName} foi publicado e o novo card já está disponível em <strong>Upload de Clientes</strong>.
                                                        </p>
                                                    </div>
                                                </div>
                                                {onCreated && (
                                                    <button
                                                        className="btn-primary"
                                                        style={{ height: '30px', fontSize: '12px' }}
                                                        onClick={() => onCreated(lastCreatedName)}
                                                    >
                                                        Usar no Disparo
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ========================================================= */}
                    {/* MODE 2: GERAR EM MASSA (MULTI-CAMPANHAS)                  */}
                    {/* ========================================================= */}
                    {creationMode === 'BULK' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                            {/* 1. PAINEL DE CONTROLES GLOBAIS DE CAMPANHA */}
                            <div className="glass-panel" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Sliders size={16} color="var(--primary-color)" />
                                        <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
                                            Configuração Global de Campanhas
                                        </h2>
                                    </div>
                                    <span className="badge badge-approved">
                                        Categoria: UTILITY
                                    </span>
                                </div>

                                {/* PRESETS E TEXTO CUSTOMIZADO NO BULK */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>
                                                PRESETS:
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(1)}
                                                className={`badge ${activePreset === 1 ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                1 Var
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(2)}
                                                className={`badge ${activePreset === 2 ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                2 Vars
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(3)}
                                                className={`badge ${activePreset === 3 ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                3 Vars
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(4)}
                                                className={`badge ${activePreset === 4 ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer', fontWeight: activePreset === 4 ? 700 : 500 }}
                                            >
                                                4V (Rifa)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset('4_corban')}
                                                className={`badge ${activePreset === '4_corban' ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer', fontWeight: activePreset === '4_corban' ? 700 : 500 }}
                                            >
                                                4V (Corban)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset('4_teste')}
                                                className={`badge ${activePreset === '4_teste' ? 'badge-approved' : 'badge-neutral'}`}
                                                style={{ cursor: 'pointer', fontWeight: activePreset === '4_teste' ? 700 : 500 }}
                                            >
                                                4v (teste)
                                            </button>
                                            {activePreset === 4 && (
                                                <button
                                                    type="button"
                                                    onClick={handleRandomizeCodes}
                                                    className="badge badge-neutral"
                                                    style={{ cursor: 'pointer', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}
                                                    title="Gera novo número de pedido aleatório rotativo de 11 dígitos"
                                                >
                                                    🎲 Rotacionar Número do Pedido
                                                </button>
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setEnableBulkCustomText(!enableBulkCustomText)}
                                            className="btn-secondary"
                                            style={{ height: '28px', fontSize: '12px', padding: '0 10px' }}
                                        >
                                            <Edit2 size={12} />
                                            {enableBulkCustomText ? 'Ocultar Edição da Mensagem' : 'Editar Mensagem Global'}
                                        </button>
                                    </div>

                                    {enableBulkCustomText && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                                            <textarea
                                                className="input-base"
                                                rows={4}
                                                value={bodyText}
                                                onChange={e => setBodyText(e.target.value)}
                                                placeholder="Corpo da mensagem com {{1}}, {{2}}..."
                                                style={{ width: '100%', fontSize: '13px' }}
                                            />
                                            {detectedVariables.length > 0 && (
                                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                                    {detectedVariables.map(v => (
                                                        <div key={v} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                            <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>{`{{${v}}}`}:</span>
                                                            <input
                                                                type="text"
                                                                className="input-base"
                                                                value={variableExamples[v] || ''}
                                                                onChange={e => setVariableExamples({ ...variableExamples, [v]: e.target.value })}
                                                                style={{ width: '120px', height: '28px', fontSize: '12px' }}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="section-divider" style={{ margin: '4px 0' }} />

                                {/* GRID: REMETENTE GLOBAL, BOTÕES GLOBAIS, MÍDIA GLOBAL */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                                    {/* Remetente Global */}
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '4px' }}>
                                            REMETENTE WABA GLOBAL
                                        </label>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                            <input
                                                type="text"
                                                className="input-base"
                                                value={globalSender}
                                                onChange={e => handleGlobalSenderChange(e.target.value)}
                                                placeholder="ex: 5511999999999"
                                                style={{ flex: 1, fontFamily: 'monospace', fontSize: '13px' }}
                                                list="saved-wabas-list-bulk"
                                            />
                                            <datalist id="saved-wabas-list-bulk">
                                                {savedWabas.map(w => (
                                                    <option key={w.number} value={w.number}>{w.label} ({w.number})</option>
                                                ))}
                                            </datalist>
                                            <button
                                                type="button"
                                                className="btn-secondary"
                                                style={{ height: '36px', fontSize: '12px', padding: '0 10px' }}
                                                onClick={handleApplyGlobalSenderToAll}
                                            >
                                                Aplicar
                                            </button>
                                        </div>
                                    </div>

                                    {/* Botões Globais (1 ou 2) */}
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '4px' }}>
                                            QUANTIDADE DE BOTÕES
                                        </label>
                                        <div className="segmented-control" style={{ width: '100%', height: '36px' }}>
                                            <button
                                                type="button"
                                                onClick={() => handleSetGlobalButtonCount(1)}
                                                className={`segmented-control-item ${buttonCount === 1 ? 'active' : ''}`}
                                                style={{ flex: 1, justifyContent: 'center', height: '30px' }}
                                            >
                                                1 Botão
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSetGlobalButtonCount(2)}
                                                className={`segmented-control-item ${buttonCount === 2 ? 'active' : ''}`}
                                                style={{ flex: 1, justifyContent: 'center', height: '30px' }}
                                            >
                                                2 Botões
                                            </button>
                                        </div>
                                    </div>

                                    {/* Idioma Global (pt_BR ou en_US) */}
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '4px' }}>
                                            IDIOMA DO TEMPLATE (LANGUAGE)
                                        </label>
                                        <div className="segmented-control" style={{ width: '100%', height: '36px' }}>
                                            <button
                                                type="button"
                                                onClick={() => setLanguage('pt_BR')}
                                                className={`segmented-control-item ${language === 'pt_BR' ? 'active' : ''}`}
                                                style={{ flex: 1, justifyContent: 'center', height: '30px', fontSize: '12px', fontWeight: language === 'pt_BR' ? 700 : 500 }}
                                            >
                                                🇧🇷 pt_BR
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setLanguage('en_US')}
                                                className={`segmented-control-item ${language === 'en_US' ? 'active' : ''}`}
                                                style={{
                                                    flex: 1,
                                                    justifyContent: 'center',
                                                    height: '30px',
                                                    fontSize: '12px',
                                                    fontWeight: language === 'en_US' ? 700 : 500,
                                                    background: language === 'en_US' ? '#eff6ff' : 'transparent',
                                                    color: language === 'en_US' ? '#1d4ed8' : 'inherit'
                                                }}
                                            >
                                                🇺🇸 en_US
                                            </button>
                                        </div>
                                    </div>

                                    {/* Mídia Global (Imagem / Vídeo / Nenhuma) */}
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                            <label style={{ margin: 0 }}>
                                                MÍDIA GLOBAL (HEADER)
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() => setActiveToolDrawer('media')}
                                                className="badge badge-approved"
                                                style={{ cursor: 'pointer', fontSize: '10.5px' }}
                                            >
                                                + Upload
                                            </button>
                                        </div>
                                        <div className="segmented-control" style={{ width: '100%', height: '36px' }}>
                                            {(['IMAGE', 'VIDEO', 'NONE'] as const).map(t => (
                                                <button
                                                    key={t}
                                                    type="button"
                                                    onClick={() => handleApplyGlobalMedia(t)}
                                                    className={`segmented-control-item ${globalHeaderType === t ? 'active' : ''}`}
                                                    style={{
                                                        flex: 1,
                                                        justifyContent: 'center',
                                                        height: '30px',
                                                        fontSize: '12px',
                                                        fontWeight: globalHeaderType === t ? 700 : 500,
                                                        background: globalHeaderType === t ? (t === 'VIDEO' ? '#ecfdf5' : t === 'IMAGE' ? '#eff6ff' : '#f3f4f6') : 'transparent',
                                                        color: globalHeaderType === t ? (t === 'VIDEO' ? '#047857' : t === 'IMAGE' ? '#1d4ed8' : '#374151') : 'inherit'
                                                    }}
                                                >
                                                    {t === 'IMAGE' ? '📷 Imagem' : t === 'VIDEO' ? '🎥 Vídeo' : '🚫 Nenhuma'}
                                                </button>
                                            ))}
                                        </div>
                                        {globalHeaderType !== 'NONE' && (
                                            <div style={{ marginTop: '6px' }}>
                                                <input
                                                    type="text"
                                                    className="input-base"
                                                    value={globalMediaUrl}
                                                    onChange={e => {
                                                        const url = e.target.value;
                                                        setGlobalMediaUrl(url);
                                                        setMediaUrl(url);
                                                        setCampaigns(prev => prev.map(c => ({
                                                            ...c,
                                                            rows: c.rows.map(r => ({ ...r, mediaUrl: url }))
                                                        })));
                                                    }}
                                                    placeholder={globalHeaderType === 'VIDEO' ? 'URL do vídeo (ex: https://.../video.mp4)' : 'URL da imagem (ex: https://.../imagem.jpg)'}
                                                    style={{ width: '100%', height: '32px', fontSize: '12px' }}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="section-divider" style={{ margin: '4px 0' }} />

                                {/* ENCURTADOR DE LINKS & ROTACIONADOR PRO INLINE */}
                                <div style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '12px',
                                    background: '#F9FAFB',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: '8px',
                                    padding: '14px'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <LinkIcon size={15} color="var(--accent-blue)" />
                                            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                                                Encurtador de Link &amp; Rotacionador PRO
                                            </span>
                                        </div>

                                        {/* Mode Switcher */}
                                        <div className="segmented-control" style={{ height: '30px', padding: '2px' }}>
                                            <button
                                                type="button"
                                                onClick={() => setInlineRotatorMode('SIMPLE')}
                                                className={`segmented-control-item ${inlineRotatorMode === 'SIMPLE' ? 'active' : ''}`}
                                                style={{ fontSize: '11.5px', padding: '0 10px', height: '26px' }}
                                            >
                                                <LinkIcon size={12} />
                                                Link Único
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setInlineRotatorMode('ROTATOR')}
                                                className={`segmented-control-item ${inlineRotatorMode === 'ROTATOR' ? 'active' : ''}`}
                                                style={{ fontSize: '11.5px', padding: '0 10px', height: '26px' }}
                                            >
                                                <Zap size={12} color={inlineRotatorMode === 'ROTATOR' ? '#16A34A' : 'currentColor'} />
                                                Rotacionador PRO (Múltiplos)
                                            </button>
                                        </div>
                                    </div>

                                    {/* MODE 1: SIMPLE SHORTENER */}
                                    {inlineRotatorMode === 'SIMPLE' ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                            <div>
                                                <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-main)', display: 'block', marginBottom: '4px' }}>
                                                    URL DE DESTINO:
                                                </label>
                                                <input
                                                    type="text"
                                                    className="input-base"
                                                    placeholder="https://meusite.com/checkout ou https://wa.me/5511999999999"
                                                    value={shortenerOriginal}
                                                    onChange={e => setShortenerOriginal(e.target.value)}
                                                    style={{ width: '100%', height: '34px', fontSize: '12.5px' }}
                                                />
                                            </div>

                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                                <div>
                                                    <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-main)', display: 'block', marginBottom: '4px' }}>
                                                        SLUG PERSONALIZADO (OPCIONAL):
                                                    </label>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                        <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontFamily: 'monospace' }}>/r/</span>
                                                        <input
                                                            type="text"
                                                            className="input-base"
                                                            placeholder="minha-oferta (automático se vazio)"
                                                            value={inlineRotatorSlug}
                                                            onChange={e => setInlineRotatorSlug(e.target.value)}
                                                            style={{ flex: 1, height: '34px', fontSize: '12px' }}
                                                        />
                                                    </div>
                                                </div>

                                                <div>
                                                    <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-main)', display: 'block', marginBottom: '4px' }}>
                                                        TÍTULO / REFERÊNCIA (OPCIONAL):
                                                    </label>
                                                    <input
                                                        type="text"
                                                        className="input-base"
                                                        placeholder="Ex: Campanha Notificação B1"
                                                        value={inlineRotatorTitle}
                                                        onChange={e => setInlineRotatorTitle(e.target.value)}
                                                        style={{ width: '100%', height: '34px', fontSize: '12.5px' }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        /* MODE 2: MULTI-TARGET ROTATOR PRO */
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                                <div>
                                                    <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-main)', display: 'block', marginBottom: '4px' }}>
                                                        TÍTULO DA CAMPANHA:
                                                    </label>
                                                    <input
                                                        type="text"
                                                        className="input-base"
                                                        placeholder="Ex: Rotação Vendas WhatsApp"
                                                        value={inlineRotatorTitle}
                                                        onChange={e => setInlineRotatorTitle(e.target.value)}
                                                        style={{ width: '100%', height: '34px', fontSize: '12.5px' }}
                                                    />
                                                </div>

                                                <div>
                                                    <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-main)', display: 'block', marginBottom: '4px' }}>
                                                        SLUG PERSONALIZADO:
                                                    </label>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                        <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontFamily: 'monospace' }}>/r/</span>
                                                        <input
                                                            type="text"
                                                            className="input-base"
                                                            placeholder="rotator-campanha"
                                                            value={inlineRotatorSlug}
                                                            onChange={e => setInlineRotatorSlug(e.target.value)}
                                                            style={{ flex: 1, height: '34px', fontSize: '12px' }}
                                                        />
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Targets & Weights List */}
                                            <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '10px', background: '#FFFFFF' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                                                        Destinos &amp; Distribuição de Pesos ({inlineTargets.length})
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={handleAddInlineTarget}
                                                        className="btn-secondary"
                                                        style={{ height: '26px', padding: '0 8px', fontSize: '11px', borderRadius: '4px' }}
                                                    >
                                                        <Plus size={11} /> Adicionar Link
                                                    </button>
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    {inlineTargets.map((target, idx) => (
                                                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                            <span style={{ fontSize: '11px', color: 'var(--text-dim)', minWidth: '16px' }}>
                                                                {idx + 1}.
                                                            </span>
                                                            <input
                                                                className="input-base"
                                                                style={{ height: '32px', fontSize: '12px', flex: 1 }}
                                                                placeholder="https://wa.me/5511... ou https://site.com"
                                                                value={target.url}
                                                                onChange={e => handleInlineTargetChange(idx, 'url', e.target.value)}
                                                            />
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    max="100"
                                                                    className="input-base"
                                                                    style={{ width: '46px', height: '32px', textAlign: 'center', fontSize: '12px', padding: '0 2px' }}
                                                                    value={target.weight}
                                                                    onChange={e => handleInlineTargetChange(idx, 'weight', e.target.value)}
                                                                />
                                                                <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#16A34A', minWidth: '40px', textAlign: 'right' }}>
                                                                    {calculateInlinePercentage(target.weight)}%
                                                                </span>
                                                            </div>
                                                            {inlineTargets.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRemoveInlineTarget(idx)}
                                                                    style={{
                                                                        width: '28px',
                                                                        height: '28px',
                                                                        borderRadius: '4px',
                                                                        border: '1px solid #FECACA',
                                                                        background: '#FEF2F2',
                                                                        color: '#DC2626',
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        justifyContent: 'center',
                                                                        cursor: 'pointer'
                                                                    }}
                                                                    title="Remover destino"
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Action Button: Generate */}
                                    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                                        <button
                                            type="button"
                                            className="btn-primary"
                                            style={{ height: '36px', fontSize: '12.5px', gap: '6px', padding: '0 16px' }}
                                            onClick={handleShortenLink}
                                            disabled={isShortening}
                                        >
                                            {isShortening ? <RotateCcw size={14} className="animate-spin" /> : inlineRotatorMode === 'SIMPLE' ? <Scissors size={14} /> : <Zap size={14} />}
                                            {isShortening ? 'Gerando Link...' : (inlineRotatorMode === 'SIMPLE' ? 'Gerar Link Encurtado' : 'Gerar Rotacionador PRO')}
                                        </button>
                                    </div>

                                    {/* Link Output com botões de aplicação */}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', background: '#FFFFFF', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: '220px' }}>
                                            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                                                LINK GERADO:
                                            </span>
                                            <code style={{ fontSize: '12.5px', color: shortenerResult ? '#16A34A' : 'var(--text-main)', fontWeight: 600 }}>
                                                {shortenerResult || globalLinkInput || 'Nenhum link gerado ainda'}
                                            </code>
                                        </div>

                                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                            {shortenerResult && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={handleCopyShortLink}
                                                        className="badge"
                                                        style={{ background: copiedShortLink ? '#f0fdf4' : '#ffffff', color: copiedShortLink ? '#15803d' : '#4b5563', cursor: 'pointer', border: '1px solid var(--border-subtle)', height: '28px', padding: '0 10px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                                    >
                                                        {copiedShortLink ? <Check size={12} color="#16A34A" /> : <Copy size={12} />}
                                                        {copiedShortLink ? 'Copiado!' : 'Copiar'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => window.open(shortenerResult, '_blank')}
                                                        className="badge"
                                                        style={{ background: '#ffffff', color: 'var(--accent-blue)', cursor: 'pointer', border: '1px solid var(--border-subtle)', height: '28px', padding: '0 10px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                                        title="Testar link em nova aba"
                                                    >
                                                        <ExternalLink size={12} />
                                                        Testar Link
                                                    </button>
                                                </>
                                            )}
                                            <button
                                                type="button"
                                                className="badge badge-approved"
                                                style={{ cursor: 'pointer', height: '28px', padding: '0 10px', fontSize: '11.5px' }}
                                                onClick={() => handleApplyGlobalLink(0)}
                                            >
                                                Aplicar no B1
                                            </button>
                                            {buttonCount === 2 && (
                                                <button
                                                    type="button"
                                                    className="badge badge-pending"
                                                    style={{ cursor: 'pointer', height: '28px', padding: '0 10px', fontSize: '11.5px' }}
                                                    onClick={() => handleApplyGlobalLink(1)}
                                                >
                                                    Aplicar no B2
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                                        💡 Todos os links gerados são salvos automaticamente no módulo <b>Encurtador &amp; Rotator</b> e redirecionam instantaneamente via <code>/r/:slug</code>.
                                    </span>
                                </div>
                            </div>

                            {/* 2. CAMPANHAS (BATCHES) */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                <h2 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                                    Campanhas ({campaigns.length})
                                </h2>
                                <button
                                    className="btn-primary"
                                    onClick={() => setCampaigns([...campaigns, {
                                        id: `camp_${Date.now()}`,
                                        prefix: `campanha_${campaigns.length + 1}_`,
                                        rows: []
                                    }])}
                                    style={{ height: '32px', fontSize: '12.5px' }}
                                >
                                    <Plus size={14} /> Nova Campanha
                                </button>
                            </div>

                            {/* Campaign Batch Cards */}
                            {campaigns.map((camp, cIdx) => (
                                <div key={camp.id} className="glass-panel" style={{ padding: '16px' }}>
                                    {/* Campaign Card Header */}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ width: '22px', height: '22px', borderRadius: '4px', background: '#eff6ff', color: 'var(--accent-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: '11px', border: '1px solid #bfdbfe' }}>
                                                {cIdx + 1}
                                            </span>
                                            <div>
                                                <label style={{ fontSize: '11px', display: 'block' }}>
                                                    PREFIXO
                                                </label>
                                                <input
                                                    type="text"
                                                    value={camp.prefix}
                                                    onChange={e => {
                                                        const val = e.target.value.toLowerCase().replace(/[\s-@.]/g, '_');
                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, prefix: val } : c));
                                                    }}
                                                    style={{
                                                        border: 'none',
                                                        borderBottom: '1px solid var(--accent-blue)',
                                                        background: 'transparent',
                                                        fontWeight: 600,
                                                        fontSize: '13.5px',
                                                        color: 'var(--text-main)',
                                                        outline: 'none',
                                                        padding: '1px 2px'
                                                    }}
                                                />
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                                {camp.rows.length} templates
                                            </span>
                                            {campaigns.length > 1 && (
                                                <button
                                                    onClick={() => setCampaigns(campaigns.filter(c => c.id !== camp.id))}
                                                    style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                                                    title="Excluir Campanha"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Action Bar for this Campaign */}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', background: '#f9fafb', padding: '8px 12px', borderRadius: '6px', margin: '10px 0' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>
                                                LINHAS:
                                            </span>
                                            <input
                                                type="number"
                                                min={1}
                                                max={50}
                                                value={queueSize}
                                                onChange={e => setQueueSize(parseInt(e.target.value, 10) || 1)}
                                                style={{ width: '54px', height: '28px', padding: '0 6px', borderRadius: '4px', border: '1px solid var(--border-subtle)', textAlign: 'center', fontSize: '12px' }}
                                            />
                                            <button
                                                className="btn-primary"
                                                style={{ height: '28px', fontSize: '12px', padding: '0 10px' }}
                                                onClick={() => autoGenerateRows(queueSize, camp.id)}
                                            >
                                                + Gerar {queueSize} Linhas
                                            </button>
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span className="badge badge-approved">
                                                {buttonCount === 1 ? '1 Botão' : '2 Botões'}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Campaign Rows Table */}
                                    {camp.rows.length > 0 ? (
                                        <div className="bulk-table-container">
                                            <table className="bulk-table">
                                                <thead>
                                                    <tr>
                                                        <th>SUFIXO</th>
                                                        <th>REMETENTE</th>
                                                        <th>MÍDIA</th>
                                                        <th>B1 TIPO</th>
                                                        <th>B1 TEXTO</th>
                                                        <th>B1 LINK/RESPOSTA</th>
                                                        {buttonCount === 2 && (
                                                            <>
                                                                <th>B2 TIPO</th>
                                                                <th>B2 TEXTO</th>
                                                                <th>B2 LINK/RESPOSTA</th>
                                                            </>
                                                        )}
                                                        <th style={{ textAlign: 'center' }}>AÇÕES</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {camp.rows.map((row, rIdx) => (
                                                        <tr key={rIdx}>
                                                            {/* Sufixo */}
                                                            <td>
                                                                <input
                                                                    type="text"
                                                                    className="bulk-row-input"
                                                                    value={row.suffix}
                                                                    onChange={e => {
                                                                        const val = e.target.value.toLowerCase().replace(/[\s-@.]/g, '_');
                                                                        const next = [...camp.rows];
                                                                        next[rIdx].suffix = val;
                                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                    }}
                                                                    style={{ width: '64px', height: '28px', fontSize: '12px' }}
                                                                />
                                                            </td>

                                                            {/* Remetente */}
                                                            <td>
                                                                <input
                                                                    type="text"
                                                                    className="bulk-row-input"
                                                                    value={row.sender !== undefined && row.sender !== '' ? row.sender : globalSender}
                                                                    onChange={e => {
                                                                        const next = [...camp.rows];
                                                                        next[rIdx].sender = e.target.value;
                                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                    }}
                                                                    placeholder="Remetente WABA"
                                                                    style={{ width: '120px', height: '28px', fontSize: '11.5px', fontFamily: 'monospace' }}
                                                                />
                                                            </td>

                                                            {/* Mídia */}
                                                            <td>
                                                                <select
                                                                    className="bulk-row-input"
                                                                    value={row.headerType}
                                                                    onChange={e => {
                                                                        const next = [...camp.rows];
                                                                        const newType = e.target.value as 'NONE' | 'IMAGE' | 'VIDEO';
                                                                        let rowUrl = next[rIdx].mediaUrl || globalMediaUrl;
                                                                        if (newType === 'VIDEO') {
                                                                            if (!rowUrl || rowUrl.includes('imgur.com') || rowUrl.endsWith('.jpeg') || rowUrl.endsWith('.jpg') || rowUrl.endsWith('.png')) {
                                                                                rowUrl = 'https://i.imgur.com/uE1VzrO.mp4';
                                                                            }
                                                                        } else if (newType === 'IMAGE') {
                                                                            if (!rowUrl || rowUrl.endsWith('.mp4') || rowUrl.endsWith('.mov')) {
                                                                                rowUrl = 'https://i.imgur.com/PSkg9mi.jpeg';
                                                                            }
                                                                        } else {
                                                                            rowUrl = '';
                                                                        }
                                                                        next[rIdx].headerType = newType;
                                                                        next[rIdx].mediaUrl = rowUrl;
                                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                    }}
                                                                    style={{ height: '28px', fontSize: '11px', padding: '0 4px', width: '92px', fontWeight: 600 }}
                                                                >
                                                                    <option value="IMAGE">📷 Imagem</option>
                                                                    <option value="VIDEO">🎥 Vídeo</option>
                                                                    <option value="NONE">🚫 Nenhuma</option>
                                                                </select>
                                                            </td>

                                                            {/* B1 Tipo */}
                                                            <td>
                                                                <select
                                                                    className="bulk-row-input"
                                                                    value={row.buttonTypes[0] || 'url'}
                                                                    onChange={e => {
                                                                        const next = [...camp.rows];
                                                                        const nextTypes = [...next[rIdx].buttonTypes];
                                                                        nextTypes[0] = e.target.value as 'url' | 'reply';
                                                                        next[rIdx].buttonTypes = nextTypes;
                                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                    }}
                                                                    style={{ width: '78px', height: '28px', fontSize: '11.5px' }}
                                                                >
                                                                    <option value="url">Link</option>
                                                                    <option value="reply">Resposta</option>
                                                                </select>
                                                            </td>

                                                            {/* B1 Texto */}
                                                            <td>
                                                                <input
                                                                    type="text"
                                                                    className="bulk-row-input"
                                                                    value={row.buttonTexts[0] || ''}
                                                                    onChange={e => {
                                                                        const next = [...camp.rows];
                                                                        const nextTexts = [...next[rIdx].buttonTexts];
                                                                        nextTexts[0] = e.target.value;
                                                                        next[rIdx].buttonTexts = nextTexts;
                                                                        setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                    }}
                                                                    style={{ width: '100px', height: '28px', fontSize: '12px' }}
                                                                />
                                                            </td>

                                                            {/* B1 Link */}
                                                            <td>
                                                                {row.buttonTypes[0] === 'reply' ? (
                                                                    <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>— Resposta —</span>
                                                                ) : (
                                                                    <input
                                                                        type="text"
                                                                        className="bulk-row-input"
                                                                        value={row.buttonUrls[0] || ''}
                                                                        onChange={e => {
                                                                            const next = [...camp.rows];
                                                                            const nextUrls = [...next[rIdx].buttonUrls];
                                                                            nextUrls[0] = e.target.value;
                                                                            next[rIdx].buttonUrls = nextUrls;
                                                                            setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                        }}
                                                                        placeholder="https://..."
                                                                        style={{ width: '140px', height: '28px', fontSize: '12px' }}
                                                                    />
                                                                )}
                                                            </td>

                                                            {/* B2 Columns (quando buttonCount === 2) */}
                                                            {buttonCount === 2 && (
                                                                <>
                                                                    <td>
                                                                        <select
                                                                            className="bulk-row-input"
                                                                            value={row.buttonTypes[1] || 'reply'}
                                                                            onChange={e => {
                                                                                const next = [...camp.rows];
                                                                                const nextTypes = [...next[rIdx].buttonTypes];
                                                                                nextTypes[1] = e.target.value as 'url' | 'reply';
                                                                                next[rIdx].buttonTypes = nextTypes;
                                                                                setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                            }}
                                                                            style={{ width: '78px', height: '28px', fontSize: '11.5px' }}
                                                                        >
                                                                            <option value="url">Link</option>
                                                                            <option value="reply">Resposta</option>
                                                                        </select>
                                                                    </td>

                                                                    <td>
                                                                        <input
                                                                            type="text"
                                                                            className="bulk-row-input"
                                                                            value={row.buttonTexts[1] || 'Não Reconheço'}
                                                                            onChange={e => {
                                                                                const next = [...camp.rows];
                                                                                const nextTexts = [...next[rIdx].buttonTexts];
                                                                                while (nextTexts.length < 2) nextTexts.push('');
                                                                                nextTexts[1] = e.target.value;
                                                                                next[rIdx].buttonTexts = nextTexts;
                                                                                setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                            }}
                                                                            style={{ width: '100px', height: '28px', fontSize: '12px' }}
                                                                        />
                                                                    </td>

                                                                    <td>
                                                                        {row.buttonTypes[1] === 'reply' ? (
                                                                            <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>— Resposta —</span>
                                                                        ) : (
                                                                            <input
                                                                                type="text"
                                                                                className="bulk-row-input"
                                                                                value={row.buttonUrls[1] || ''}
                                                                                onChange={e => {
                                                                                    const next = [...camp.rows];
                                                                                    const nextUrls = [...next[rIdx].buttonUrls];
                                                                                    while (nextUrls.length < 2) nextUrls.push('');
                                                                                    nextUrls[1] = e.target.value;
                                                                                    next[rIdx].buttonUrls = nextUrls;
                                                                                    setCampaigns(campaigns.map(c => c.id === camp.id ? { ...c, rows: next } : c));
                                                                                }}
                                                                                placeholder="https://..."
                                                                                style={{ width: '140px', height: '28px', fontSize: '12px' }}
                                                                            />
                                                                        )}
                                                                    </td>
                                                                </>
                                                            )}

                                                            {/* Ações */}
                                                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>
                                                                <div style={{ display: 'inline-flex', gap: '4px' }}>
                                                                    <button
                                                                        onClick={() => duplicateRow(camp.id, rIdx)}
                                                                        style={{ background: '#f3f4f6', border: 'none', borderRadius: '4px', padding: '4px 6px', cursor: 'pointer' }}
                                                                        title="Duplicar linha"
                                                                    >
                                                                        <Copy size={12} color="#4b5563" />
                                                                    </button>
                                                                    <button
                                                                        onClick={() => deleteRow(camp.id, rIdx)}
                                                                        style={{ background: '#fee2e2', border: 'none', borderRadius: '4px', padding: '4px 6px', cursor: 'pointer' }}
                                                                        title="Excluir linha"
                                                                    >
                                                                        <Trash2 size={12} color="#dc2626" />
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                                            Nenhum template nesta campanha. Clique em <strong>+ Gerar Linhas</strong> acima.
                                        </div>
                                    )}
                                </div>
                            ))}

                            {/* Switch Global: Apagar depois de 1 hora */}
                            <label
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    border: `1px solid ${autoDeleteAfter1h ? '#fca5a5' : 'var(--border-subtle)'}`,
                                    background: autoDeleteAfter1h ? '#fef2f2' : '#ffffff',
                                    cursor: 'pointer'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <Clock size={16} color={autoDeleteAfter1h ? '#dc2626' : '#64748b'} />
                                    <div>
                                        <div style={{ fontSize: '13px', fontWeight: 600, color: autoDeleteAfter1h ? '#991b1b' : 'var(--text-main)' }}>
                                            Apagar todos os templates deste lote depois de 1 hora
                                        </div>
                                        <div style={{ fontSize: '11.5px', color: autoDeleteAfter1h ? '#b91c1c' : 'var(--text-muted)' }}>
                                            Ativa exclusão automática em 1h no servidor (com contagem regressiva visível na aba Templates).
                                        </div>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={autoDeleteAfter1h}
                                    onChange={(e) => setAutoDeleteAfter1h(e.target.checked)}
                                    style={{ width: '18px', height: '18px', accentColor: '#dc2626', cursor: 'pointer' }}
                                />
                            </label>

                            {/* Global Bulk Action Button */}
                            <button
                                className="btn-primary"
                                onClick={handleRunBulkGeneration}
                                disabled={isGeneratingBulk || hasBulkValidationErrors}
                                style={{
                                    height: '38px',
                                    borderRadius: '6px',
                                    fontSize: '13.5px',
                                    fontWeight: 600,
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '8px'
                                }}
                            >
                                {isGeneratingBulk ? (
                                    <>
                                        <Activity size={16} className="animate-spin" />
                                        {bulkProgress.message || 'Processando templates em lote...'}
                                    </>
                                ) : (
                                    <>
                                        <Send size={15} />
                                        Publicar Campanhas na Meta
                                    </>
                                )}
                            </button>

                            {/* Real-time Progress Bar */}
                            {isGeneratingBulk && (
                                <div style={{ background: '#f9fafb', padding: '12px 14px', borderRadius: '6px', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div>
                                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                                            Progresso: {bulkProgress.current} de {bulkProgress.total}
                                        </span>
                                        <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                                            {bulkProgress.message}
                                        </p>
                                    </div>
                                    <button
                                        className="btn-secondary"
                                        onClick={() => { abortBulkRef.current = true; }}
                                        style={{ height: '30px', fontSize: '12px', color: '#dc2626' }}
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            )}

                            {/* Logs */}
                            {(operationSuccesses.length > 0 || operationErrors.length > 0) && (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                    {/* Successes */}
                                    <div className="glass-panel" style={{ padding: '12px 14px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 600, color: '#15803d' }}>
                                                CRIADOS ({operationSuccesses.length})
                                            </span>
                                            <button
                                                onClick={() => setOperationSuccesses([])}
                                                style={{ background: 'transparent', border: 'none', fontSize: '11px', color: 'var(--text-dim)', cursor: 'pointer' }}
                                            >
                                                Limpar
                                            </button>
                                        </div>
                                        <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {operationSuccesses.map((s, idx) => (
                                                <div key={idx} style={{ fontSize: '12px', padding: '4px 6px', background: '#f0fdf4', borderRadius: '4px', color: '#166534', display: 'flex', justifyContent: 'space-between' }}>
                                                    <strong>{s.name}</strong>
                                                    <span style={{ fontSize: '11px', color: '#15803d' }}>{s.timestamp}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Errors */}
                                    <div className="glass-panel" style={{ padding: '12px 14px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 600, color: '#b91c1c' }}>
                                                ERROS ({operationErrors.length})
                                            </span>
                                            <button
                                                onClick={() => setOperationErrors([])}
                                                style={{ background: 'transparent', border: 'none', fontSize: '11px', color: 'var(--text-dim)', cursor: 'pointer' }}
                                            >
                                                Limpar
                                            </button>
                                        </div>
                                        <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {operationErrors.map((err, idx) => (
                                                <div key={idx} style={{ fontSize: '11.5px', padding: '4px 6px', background: '#fef2f2', borderRadius: '4px', color: '#991b1b' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                                                        <span>{err.name}</span>
                                                        <span style={{ fontSize: '10.5px' }}>{err.timestamp}</span>
                                                    </div>
                                                    <div style={{ fontSize: '11px', marginTop: '2px', opacity: 0.9 }}>
                                                        {err.error}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* RIGHT COLUMN: WHATSAPP SMARTPHONE PREVIEW & TECHNICAL PAYLOAD VIEWER */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'sticky', top: '24px' }}>

                    {/* 1. WHATSAPP SMARTPHONE PREVIEW */}
                    <div className="glass-panel" style={{ padding: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
                            <Smartphone size={16} color="var(--primary-color)" />
                            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
                                Preview WhatsApp
                            </h3>
                        </div>

                        {/* Phone Mockup Frame */}
                        <div style={{
                            background: '#efeae2',
                            borderRadius: '12px',
                            padding: '12px 10px',
                            border: '1px solid rgba(0,0,0,0.08)',
                            boxShadow: 'var(--shadow-subtle)'
                        }}>
                            {/* WhatsApp Chat Header */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '8px', borderBottom: '1px solid rgba(0,0,0,0.06)', marginBottom: '10px' }}>
                                <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', fontWeight: 700, fontSize: '11px' }}>
                                    W
                                </div>
                                <div style={{ overflow: 'hidden' }}>
                                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#111b21', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {selectedSender || 'Remetente Oficial'}
                                    </div>
                                    <div style={{ fontSize: '10.5px', color: '#667781' }}>
                                        Conta Oficial do WhatsApp
                                    </div>
                                </div>
                            </div>

                            {/* WhatsApp Speech Bubble */}
                            <div style={{
                                background: '#ffffff',
                                borderRadius: '8px',
                                padding: '10px',
                                boxShadow: '0 1px 1px rgba(0,0,0,0.06)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px'
                            }}>
                                {/* Media Header Preview */}
                                {(() => {
                                    const activeHeader = creationMode === 'BULK' ? globalHeaderType : headerType;
                                    const activeMedia = creationMode === 'BULK' ? globalMediaUrl : mediaUrl;

                                    if (activeHeader === 'NONE') return null;

                                    return (
                                        <div style={{
                                            borderRadius: '6px',
                                            overflow: 'hidden',
                                            background: '#0f172a',
                                            height: '130px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#ffffff',
                                            position: 'relative'
                                        }}>
                                            {activeHeader === 'IMAGE' && (
                                                activeMedia ? (
                                                    <img
                                                        src={activeMedia}
                                                        alt="Preview Header"
                                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                        onError={e => { (e.target as HTMLElement).style.display = 'none'; }}
                                                    />
                                                ) : (
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', opacity: 0.6 }}>
                                                        <ImageIcon size={26} />
                                                        <span style={{ fontSize: '11px' }}>Imagem do Cabeçalho</span>
                                                    </div>
                                                )
                                            )}
                                            {activeHeader === 'VIDEO' && (
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', opacity: 0.9 }}>
                                                    <div style={{
                                                        width: '40px',
                                                        height: '40px',
                                                        borderRadius: '50%',
                                                        background: 'rgba(16, 185, 129, 0.25)',
                                                        border: '1.5px solid #10b981',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center'
                                                    }}>
                                                        <Video size={20} color="#10b981" />
                                                    </div>
                                                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#e2e8f0' }}>Vídeo Demonstrativo</span>
                                                    <span style={{ fontSize: '10px', color: '#94a3b8', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {activeMedia || 'video.mp4'}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* Body Text with Dynamic Variables Replaced */}
                                <div style={{ fontSize: '13px', color: '#111b21', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                                    {(() => {
                                        let txt = bodyText;
                                        detectedVariables.forEach(v => {
                                            const val = variableExamples[v] || `{{${v}}}`;
                                            txt = txt.split(`{{${v}}}`).join(`[${val}]`);
                                        });
                                        return txt;
                                    })()}
                                </div>

                                {/* Footer Text */}
                                {footerText && (
                                    <div style={{ fontSize: '11px', color: '#667781', borderTop: '1px solid #f3f4f6', paddingTop: '4px' }}>
                                        {footerText}
                                    </div>
                                )}
                            </div>

                            {/* Buttons Preview */}
                            {effectiveButtons.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                                    {effectiveButtons.map((btn, i) => (
                                        <div
                                            key={i}
                                            style={{
                                                background: '#ffffff',
                                                borderRadius: '6px',
                                                height: '32px',
                                                textAlign: 'center',
                                                color: '#00a884',
                                                fontSize: '12.5px',
                                                fontWeight: 500,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '6px',
                                                boxShadow: '0 1px 1px rgba(0,0,0,0.04)'
                                            }}
                                        >
                                            {btn.type === 'URL' ? <LinkIcon size={12} /> : <MessageSquare size={12} />}
                                            {btn.text}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 2. LIVE TECHNICAL PAYLOAD VIEWER & MANUAL JSON EDITOR */}
                    <div className="glass-panel" style={{ padding: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Code size={15} color="var(--accent-blue)" />
                                <h3 style={{ margin: 0, fontSize: '13.5px', fontWeight: 600 }}>
                                    Payload Técnico
                                </h3>
                            </div>
                            <div style={{ display: 'flex', gap: '4px' }}>
                                <button
                                    onClick={handleCopyPayloadJson}
                                    className="btn-secondary"
                                    style={{ height: '26px', fontSize: '11px', padding: '0 8px' }}
                                >
                                    {copiedJson ? <Check size={11} /> : <Copy size={11} />}
                                    {copiedJson ? 'Copiado!' : 'Copiar'}
                                </button>
                                <button
                                    onClick={handleToggleManualEdit}
                                    className="btn-secondary"
                                    style={{ height: '26px', fontSize: '11px', padding: '0 8px', color: isEditingPayload ? '#dc2626' : 'inherit' }}
                                >
                                    {isEditingPayload ? 'Cancelar' : 'Editar'}
                                </button>
                            </div>
                        </div>

                        {/* Format Switcher */}
                        <div className="segmented-control" style={{ width: '100%', height: '28px', marginBottom: '8px' }}>
                            <button
                                onClick={() => setPayloadViewFormat('INFOBIP')}
                                className={`segmented-control-item ${payloadViewFormat === 'INFOBIP' ? 'active' : ''}`}
                                style={{ flex: 1, justifyContent: 'center', height: '24px', fontSize: '11px' }}
                            >
                                Infobip
                            </button>
                            <button
                                onClick={() => setPayloadViewFormat('META_DIRECT')}
                                className={`segmented-control-item ${payloadViewFormat === 'META_DIRECT' ? 'active' : ''}`}
                                style={{ flex: 1, justifyContent: 'center', height: '24px', fontSize: '11px' }}
                            >
                                Meta Direct
                            </button>
                        </div>

                        {/* JSON Code Area */}
                        <div style={{
                            background: '#0f172a',
                            borderRadius: '6px',
                            padding: '10px',
                            maxHeight: '240px',
                            overflowY: 'auto'
                        }}>
                            {isEditingPayload ? (
                                <textarea
                                    value={manualPayloadStr}
                                    onChange={e => setManualPayloadStr(e.target.value)}
                                    style={{
                                        width: '100%',
                                        height: '200px',
                                        background: 'transparent',
                                        border: 'none',
                                        color: '#34d399',
                                        fontFamily: 'Consolas, monospace',
                                        fontSize: '11px',
                                        lineHeight: 1.4,
                                        outline: 'none',
                                        resize: 'none'
                                    }}
                                />
                            ) : (
                                <pre style={{
                                    margin: 0,
                                    color: '#34d399',
                                    fontFamily: 'Consolas, monospace',
                                    fontSize: '11px',
                                    lineHeight: 1.4,
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-all'
                                }}>
                                    <code>{formattedPayloadString}</code>
                                </pre>
                            )}
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
};

export default TemplateCreatorWizard;
