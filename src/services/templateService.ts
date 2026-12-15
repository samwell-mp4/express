import { InfobipAccountTemplate } from '../types';
import { getStoredAuthToken } from './api';

export interface TemplateLifecycleJob {
    id: number;
    template_name: string;
    template_id?: string;
    sender?: string;
    auto_delete_at?: string | null;
    watch_paused?: boolean;
    status: string;
    reason?: string;
    last_infobip_category?: string;
    last_infobip_status?: string;
    last_checked_at?: string;
    completed_at?: string;
    created_at?: string;
    error_message?: string | null;
}

export interface TemplateDeleteJobLog {
    name: string;
    ok: boolean;
    mediaStripped?: boolean;
    message: string;
    time: string;
}

export interface TemplateDeleteJobStatus {
    jobId: string;
    mode: 'delete' | 'clean_paused';
    status: 'RUNNING' | 'COMPLETED';
    total: number;
    processed: number;
    deletedCount: number;
    failedCount: number;
    currentTemplate: string;
    logs: TemplateDeleteJobLog[];
    deletedNames: string[];
    startedAt: string;
    finishedAt?: string | null;
}

const STORAGE_KEY = 'plugesales_meta_templates_cache_v3';

// Seed inicial verificado diretamente na API Infobip da BM do Luiz (últimos dias)
export const INITIAL_VERIFIED_TEMPLATES: InfobipAccountTemplate[] = [
    {
        id: 'rifa_4v',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'rifa_4v',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Pedido confirmado!\n ݀  ݀  ݀  ݀  ݀  ݀  ݀  ݀ \n\n{{1}}\n\nInformo que {{2}}\n\n{{3}}\n\n{{4}}\n ݀  ݀  ݀  ݀  ݀  ݀  ݀ \n\nObrigado.',
                examples: [
                    'Geraldo',
                    'seu pedido de número 34634574754 está próximo de sair para entrega',
                    'Esperamos que goste!',
                    'Para rastrear seu pedido, clique abaixo.'
                ]
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-11-10T12:00:00.000+0000',
        lastUpdatedAt: '2026-11-10T12:00:00.000+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: 'corban_4v',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'corban_4v',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Análise Concluída!\n\nOlá {{1}}, tudo bem?\n\nInformo a você que, {{2}}\n\n{{3}}\n\n{{4}}\n\nObrigado.',
                examples: [
                    'Geraldo',
                    'sua proposta de crédito foi aprovada com sucesso',
                    'Os valores já estão disponíveis para liberação imediata.',
                    'Para verificar os detalhes do seu contrato, clique no botão abaixo.'
                ]
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-11-10T12:00:00.000+0000',
        lastUpdatedAt: '2026-11-10T12:00:00.000+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: 'teste_4v',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'teste_4v',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Você tem um compromisso próximo!\n\nOlá! {{1}}\n\n{{2}}\n\n{{3}}\n\n{{4}}\n\nObrigado.',
                examples: [
                    'Geraldo',
                    'sua consulta está agendada para amanhã às 14:00',
                    'Por favor chegue com 15 minutos de antecedência.',
                    'Caso precise remarcar, responda ou utilize o botão abaixo.'
                ]
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-11-10T12:00:00.000+0000',
        lastUpdatedAt: '2026-11-10T12:00:00.000+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: 'pedido_confirmado_4v',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'pedido_confirmado_4v',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Pedido confirmado!\n ݀  ݀  ݀  ݀  ݀  ݀  ݀  ݀ \n\n{{1}}\n\nInformo que {{2}}\n\n{{3}}\n\n{{4}}\n ݀  ݀  ݀  ݀  ݀  ݀  ݀ \n\nObrigado.',
                examples: [
                    'Geraldo',
                    'seu pedido de número 34634574754 está próximo de sair para entrega',
                    'Esperamos que goste!',
                    'Para rastrear seu pedido, clique abaixo.'
                ]
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-10-24T12:00:00.000+0000',
        lastUpdatedAt: '2026-10-24T12:00:00.000+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: '1780317556534479',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'ivo_01',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.',
                examples: ['Leandro', '7164427']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T12:00:59.322+0000',
        lastUpdatedAt: '2026-09-28T11:10:41.422+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: '2067930520510193',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'ivo_02',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.',
                examples: ['Leandro', '7164427']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T12:01:06.889+0000',
        lastUpdatedAt: '2026-09-28T11:02:14.967+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: '1075783028702398',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'ivo_03',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.',
                examples: ['Leandro', '7164427']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T12:01:15.364+0000',
        lastUpdatedAt: '2026-09-28T11:13:22.148+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: '956209487540162',
        businessAccountId: 947619051737869,
        businessName: 'BM do Luiz (+1 555-932-1381)',
        name: 'ivo_04',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.',
                examples: ['Leandro', '7164427']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/ivo' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T12:01:23.001+0000',
        lastUpdatedAt: '2026-09-28T11:16:34.116+0000',
        _account: 'BM do Luiz',
        _accountId: 'luiz',
        _sender: '15559321381',
        _senderFormatted: '+1 555-932-1381'
    },
    {
        id: '28467468876244578',
        businessAccountId: 2453259158418655,
        businessName: 'Transalmeida Transportes Rodoviarios LTDA',
        name: 'new_transalmeida_9014_2809_04',
        language: 'pt_BR',
        status: 'PENDING',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}\n\nRecebemos sua solicitação {{2}} e precisamos confirmar algumas informações para dar continuidade ao atendimento.\n\nPara seguir com essa solicitação, utilize uma das opções abaixo.',
                examples: ['Leandro', '7164427']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Clique Aqui', url: 'https://fastdispatch.com.br/r/TRANSALMEIDA' },
                { type: 'QUICK_REPLY', text: 'Não Reconheço' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-28T19:56:57.334+0000',
        lastUpdatedAt: '2026-09-28T19:56:57.336+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1583324726750616',
        businessAccountId: 875786408937731,
        businessName: 'Super10 Prêmios',
        name: 'super10_2609_2',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}!\n\nConfirmamos a atualização do seu comprovante digital {{2}}.\n\n{{3}}\n\nClique no botão abaixo para acessar o documento e validar.',
                examples: ['Marcio', 'protocolo nº 918231', 'Seu número da sorte já está ativo']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Ver Comprovante', url: 'https://super10premios.com/validar' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T01:57:11.006+0000',
        lastUpdatedAt: '2026-09-28T00:58:58.947+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1622722989429544',
        businessAccountId: 875786408937731,
        businessName: 'Luiz Fernando Comércio',
        name: 'luizfernando__4',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Prezado(a) {{1}},\n\nInformamos que seu pedido {{2}} teve alteração de status.\n\n{{3}}\n\nAcesse o link abaixo para visualizar os detalhes completos.',
                examples: ['Carlos', '#847291', 'Disponível para entrega']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Consultar Pedido', url: 'https://rastreio.luizfernando.com/' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T01:41:12.649+0000',
        lastUpdatedAt: '2026-09-28T00:44:04.828+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '2265402724235682',
        businessAccountId: 875786408937731,
        businessName: 'Barbosa Vendas & Distribuição',
        name: 'barbosavnds__3',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}!\n\nRecebemos sua mensagem referente a {{2}}.\n\n{{3}}\n\nClique no botão abaixo para atendimento prioritário com nossa equipe.',
                examples: ['Juliana', 'pedido #44321', 'Nossa equipe está pronta para te atender']
            },
            buttons: [
                { type: 'URL', text: 'Atendimento Rápido', url: 'https://barbosavendas.com/atendimento' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-27T02:20:31.888+0000',
        lastUpdatedAt: '2026-09-28T01:29:49.984+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1349292680099561',
        businessAccountId: 875786408937731,
        businessName: 'Alexander David Assessoria',
        name: 'alexanderdavid_4',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'MARKETING',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}!\n\nTemos uma atualização importante sobre {{2}}.\n\n{{3}}\n\nConfira todos os detalhes no link abaixo:',
                examples: ['Roberto', 'sua proposta exclusiva', 'Condições especiais válidas até hoje']
            },
            footer: { text: 'Digite "sair" para não receber mais mensagens' },
            buttons: [
                { type: 'URL', text: 'Acessar Proposta', url: 'https://alexanderdavid.com/oferta' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-26T23:11:45.085+0000',
        lastUpdatedAt: '2026-09-27T22:25:44.543+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1027683050023911',
        businessAccountId: 875786408937731,
        businessName: 'Atendimento Geral',
        name: 'final_1743_02',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}!\n\nInformamos que seu comprovante digital {{2}} foi emitido com sucesso.\n\nPara visualizar, clique no botão abaixo.',
                examples: ['Ana', '#77621']
            },
            buttons: [
                { type: 'URL', text: 'Abrir Comprovante', url: 'https://fastdispatch.com.br/c/final1743' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-24T18:16:24.763+0000',
        lastUpdatedAt: '2026-09-25T17:23:23.490+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1828382708133807',
        businessAccountId: 875786408937731,
        businessName: 'Fábio Consultoria',
        name: 'fabio_01',
        language: 'pt_BR',
        status: 'APPROVED',
        category: 'UTILITY',
        structure: {
            body: {
                text: 'Olá {{1}}!\n\nSeu protocolo {{2}} está pronto para consulta.\n\nPara conferir, clique no link abaixo.',
                examples: ['Marcos', 'PR-2026-09']
            },
            buttons: [
                { type: 'URL', text: 'Ver Protocolo', url: 'https://consultoriafabio.com.br/ver' }
            ]
        },
        createdAt: '2026-09-20T11:29:31.300+0000',
        lastUpdatedAt: '2026-09-21T10:37:13.370+0000',
        _account: 'BM do Luiz'
    },
    {
        id: '1514132343531295',
        businessAccountId: 875786408937731,
        businessName: 'Pedro Serviços',
        name: 'pedro_05003',
        language: 'pt_BR',
        status: 'PENDING',
        category: 'MARKETING',
        structure: {
            header: { format: 'IMAGE' },
            body: {
                text: 'Olá {{1}}!\n\nVocê recebeu uma notificação sobre {{2}}.\n\nClique no botão abaixo para verificar.',
                examples: ['Felipe', 'seu cupom de desconto']
            },
            buttons: [
                { type: 'URL', text: 'Resgatar Agora', url: 'https://pedroservicos.com/cupom' }
            ],
            type: 'MEDIA'
        },
        createdAt: '2026-09-18T13:26:40.786+0000',
        lastUpdatedAt: '2026-09-18T13:31:05.999+0000',
        _account: 'BM do Luiz'
    }
];

export const templateService = {
    /**
     * Retorna os templates salvos no LocalStorage
     */
    getCached(): { templates: InfobipAccountTemplate[]; timestamp: string } {
        try {
            let raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                raw = localStorage.getItem('plugesales_meta_templates_cache_v2');
            }
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.templates) && parsed.templates.length > 0) {
                    const existingNames = new Set(parsed.templates.map((t: any) => (t.name || '').trim().toLowerCase()));
                    let updated = false;

                    const initMap = new Map(INITIAL_VERIFIED_TEMPLATES.map(t => [(t.name || '').trim().toLowerCase(), t]));
                    for (const t of parsed.templates) {
                        const nameKey = (t.name || '').trim().toLowerCase();
                        const initialMatch = initMap.get(nameKey);
                        if (initialMatch && initialMatch.structure?.body?.text && t.structure?.body?.text !== initialMatch.structure.body.text) {
                            t.structure = { ...t.structure, body: { ...t.structure?.body, text: initialMatch.structure.body.text } };
                            updated = true;
                        }
                    }

                    for (const initTpl of INITIAL_VERIFIED_TEMPLATES) {
                        if (!existingNames.has(initTpl.name.trim().toLowerCase())) {
                            parsed.templates.unshift(initTpl);
                            updated = true;
                        }
                    }
                    if (updated || !localStorage.getItem(STORAGE_KEY)) {
                        this.saveCached(parsed.templates);
                    }
                    return parsed;
                }
            }
        } catch (e) {
            console.warn('Erro ao ler cache de templates:', e);
        }

        // Retorna seed inicial verificado se não houver cache
        return {
            templates: INITIAL_VERIFIED_TEMPLATES,
            timestamp: new Date().toISOString()
        };
    },

    /**
     * Salva templates no LocalStorage
     */
    saveCached(templates: InfobipAccountTemplate[]) {
        try {
            const payload = {
                templates,
                timestamp: new Date().toISOString()
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        } catch (e) {
            console.warn('Erro ao salvar cache de templates:', e);
        }
    },

    /**
     * Busca templates via proxy /api/meta-templates
     */
    async fetchRecentTemplates(since = '2026-09-21T00:00:00Z', force = false): Promise<{ templates: InfobipAccountTemplate[]; timestamp: string }> {
        try {
            const res = await fetch(`/api/meta-templates?since=${encodeURIComponent(since)}&force=${force ? 'true' : 'false'}`);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.templates) && data.templates.length > 0) {
                    // Mesclar com seed inicial para garantir cobertura total
                    const mergedMap = new Map<string, InfobipAccountTemplate>();
                    for (const t of data.templates) {
                        mergedMap.set(t.name, t);
                    }
                    for (const t of INITIAL_VERIFIED_TEMPLATES) {
                        const d = new Date(t.lastUpdatedAt || t.createdAt || 0).getTime();
                        if (d >= new Date(since).getTime() && !mergedMap.has(t.name)) {
                            mergedMap.set(t.name, t);
                        }
                    }

                    const merged = Array.from(mergedMap.values()).sort((a, b) => {
                        const timeA = new Date(a.lastUpdatedAt || a.createdAt || 0).getTime();
                        const timeB = new Date(b.lastUpdatedAt || b.createdAt || 0).getTime();
                        return timeB - timeA;
                    });

                    this.saveCached(merged);
                    return {
                        templates: merged,
                        timestamp: data.timestamp || new Date().toISOString()
                    };
                }
            }
        } catch (err) {
            console.warn('Erro ao buscar templates via API proxy:', err);
        }

        // Fallback: Retorna o cache ou o seed inicial
        return this.getCached();
    },

    /**
     * Busca templates vinculados a um número de remetente específico na BM do Luiz
     */
    async fetchTemplatesBySender(senderNumber: string, force = true): Promise<{ templates: InfobipAccountTemplate[]; sender: string; timestamp: string }> {
        const clean = senderNumber.replace(/\D/g, '');
        if (!clean) {
            return { templates: [], sender: '', timestamp: new Date().toISOString() };
        }

        try {
            const res = await fetch(`/api/meta-templates?sender=${encodeURIComponent(clean)}&force=${force ? 'true' : 'false'}`);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.templates)) {
                    return {
                        templates: data.templates,
                        sender: data.sender || clean,
                        timestamp: data.timestamp || new Date().toISOString()
                    };
                }
            }
        } catch (err) {
            console.warn(`Erro ao buscar templates para o remetente ${senderNumber}:`, err);
        }

        // Fallback: verificar se já existem templates no cache geral que correspondam a esse remetente
        const cached = this.getCached();
        const matched = cached.templates.filter(t => {
            const tSender = (t._sender || '').replace(/\D/g, '');
            return tSender === clean || (t._senderFormatted || '').includes(clean);
        });

        return {
            templates: matched,
            sender: clean,
            timestamp: cached.timestamp
        };
    },

    /**
     * Exclui um template individual na Infobip/Meta e remove do cache local
     */
    async deleteTemplate(template: InfobipAccountTemplate): Promise<{ success: boolean; error?: string }> {
        const token = getStoredAuthToken();
        const res = await fetch('/api/meta-templates', {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
                id: template.id,
                name: template.name,
                sender: template._sender || '',
                status: template.status,
                category: template.category,
                structure: template.structure
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            return { success: false, error: data.error || `Erro HTTP ${res.status}` };
        }

        const cached = this.getCached();
        const filtered = cached.templates.filter(
            t => !(t.name === template.name && (t._sender || '') === (template._sender || ''))
        );
        this.saveCached(filtered);
        return { success: true };
    },

    /**
     * Exclui múltiplos templates em massa na Infobip/Meta e remove do cache local
     */
    async bulkDeleteTemplates(templates: InfobipAccountTemplate[]): Promise<{
        success: boolean;
        deletedCount: number;
        failedCount: number;
        deleted: Array<{ name?: string; id?: string }>;
        failed: Array<{ name?: string; id?: string; error?: string }>;
        error?: string;
    }> {
        const token = getStoredAuthToken();
        const res = await fetch('/api/meta-templates/bulk-delete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
                items: templates.map(t => ({
                    id: t.id,
                    name: t.name,
                    sender: t._sender || '',
                    status: t.status,
                    category: t.category,
                    structure: t.structure
                }))
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            return {
                success: false,
                deletedCount: 0,
                failedCount: templates.length,
                deleted: [],
                failed: [],
                error: data.error || `Erro HTTP ${res.status}`
            };
        }

        const deletedNames = new Set((data.deleted || []).map((d: any) => d.name || d.id));
        const cached = this.getCached();
        const filtered = cached.templates.filter(t => !deletedNames.has(t.name) && !deletedNames.has(t.id));
        this.saveCached(filtered);

        return {
            success: true,
            deletedCount: data.deletedCount || 0,
            failedCount: data.failedCount || 0,
            deleted: data.deleted || [],
            failed: data.failed || []
        };
    },

    /**
     * Registra template(s) no worker Redis/Postgres para monitorar PAUSED (5-10min) e/ou auto-exclusão em 1h
     */
    async scheduleLifecycleJobs(items: Array<{
        name: string;
        id?: string;
        sender?: string;
        autoDeleteAfter1h?: boolean;
        watchPaused?: boolean;
    }>): Promise<{ success: boolean; count?: number }> {
        try {
            const token = getStoredAuthToken();
            const res = await fetch('/api/meta-templates/schedule-lifecycle', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ items })
            });
            return await res.json().catch(() => ({ success: false }));
        } catch {
            return { success: false };
        }
    },

    /**
     * Lista jobs ativos e histórico recente de auto-exclusões (Marketing / Pausados / 1h)
     */
    async getLifecycleJobs(): Promise<{ jobs: TemplateLifecycleJob[]; recentCompleted: TemplateLifecycleJob[] }> {
        try {
            const token = getStoredAuthToken();
            const res = await fetch('/api/meta-templates/lifecycle-jobs', {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) return { jobs: [], recentCompleted: [] };
            const data = await res.json().catch(() => ({}));
            return {
                jobs: Array.isArray(data.jobs) ? data.jobs : [],
                recentCompleted: Array.isArray(data.recentCompleted) ? data.recentCompleted : []
            };
        } catch {
            return { jobs: [], recentCompleted: [] };
        }
    },

    /**
     * Cancela a auto-exclusão de 1h de um template
     */
    async cancelAutoDelete(name: string, sender?: string): Promise<boolean> {
        try {
            const token = getStoredAuthToken();
            const res = await fetch('/api/meta-templates/lifecycle-jobs', {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ name, sender: sender || '' })
            });
            return res.ok;
        } catch {
            return false;
        }
    },

    /**
     * Remove mídia (foto/vídeo) via PATCH + salva + exclui templates pausados (FIRST_PAUSED / SECOND_PAUSED)
     */
    async cleanAndDeletePausedTemplates(templates: InfobipAccountTemplate[]): Promise<{
        success: boolean;
        deletedCount: number;
        failedCount: number;
        deleted: Array<{ name?: string; id?: string; mediaStripped?: boolean }>;
        failed: Array<{ name?: string; id?: string; error?: string }>;
        error?: string;
    }> {
        const token = getStoredAuthToken();
        const res = await fetch('/api/meta-templates/clean-paused-bulk', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
                items: templates.map(t => ({
                    id: t.id,
                    name: t.name,
                    sender: t._sender || '',
                    status: t.status,
                    category: t.category,
                    structure: t.structure
                }))
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            return {
                success: false,
                deletedCount: 0,
                failedCount: templates.length,
                deleted: [],
                failed: [],
                error: data.error || `Erro HTTP ${res.status}`
            };
        }

        const deletedNames = new Set((data.deleted || []).map((d: any) => d.name || d.id));
        const cached = this.getCached();
        const filtered = cached.templates.filter(t => !deletedNames.has(t.name) && !deletedNames.has(t.id));
        this.saveCached(filtered);

        return {
            success: true,
            deletedCount: data.deletedCount || 0,
            failedCount: data.failedCount || 0,
            deleted: data.deleted || [],
            failed: data.failed || []
        };
    },

    /**
     * Inicia job assíncrono no servidor para exclusão/limpeza em massa (sobrevive troca de aba/janela)
     */
    async startDeleteJob(
        templates: InfobipAccountTemplate[],
        mode: 'delete' | 'clean_paused'
    ): Promise<{ success: boolean; jobId?: string; job?: TemplateDeleteJobStatus; error?: string }> {
        const token = getStoredAuthToken();
        const res = await fetch('/api/meta-templates/start-delete-job', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
                mode,
                items: templates.map(t => ({
                    id: t.id,
                    name: t.name,
                    sender: t._sender || '',
                    status: t.status,
                    category: t.category,
                    structure: t.structure
                }))
            })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            return { success: false, error: data.error || `Erro HTTP ${res.status}` };
        }
        return { success: true, jobId: data.jobId, job: data.job };
    },

    /**
     * Consulta o progresso em tempo real de um job de exclusão
     */
    async getDeleteJobStatus(jobId: string): Promise<TemplateDeleteJobStatus | null> {
        try {
            const token = getStoredAuthToken();
            const res = await fetch(`/api/meta-templates/delete-job?jobId=${encodeURIComponent(jobId)}`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) return null;
            const data = await res.json().catch(() => ({}));
            return data.job || null;
        } catch {
            return null;
        }
    }
};
