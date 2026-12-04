import React from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, Minimize2, Maximize2, X, Trash2 } from 'lucide-react';
import { TemplateDeleteJobStatus } from '../services/templateService';

interface TemplateDeleteProgressModalProps {
    job: TemplateDeleteJobStatus;
    isMinimized: boolean;
    onToggleMinimize: () => void;
    onClose: () => void;
}

export const TemplateDeleteProgressModal: React.FC<TemplateDeleteProgressModalProps> = ({
    job,
    isMinimized,
    onToggleMinimize,
    onClose
}) => {
    const isFinished = job.status === 'COMPLETED';
    const pct = job.total > 0 ? Math.min(100, Math.round((job.processed / job.total) * 100)) : 0;

    // Modo Minimizado: Card flutuante no canto inferior direito (continua visível em qualquer aba!)
    if (isMinimized) {
        return (
            <div style={{
                position: 'fixed',
                bottom: '20px',
                right: '20px',
                zIndex: 99999,
                width: '320px',
                background: '#0f172a',
                color: '#ffffff',
                borderRadius: '12px',
                padding: '12px 14px',
                boxShadow: '0 20px 35px -5px rgba(15, 23, 42, 0.45)',
                border: `1px solid ${isFinished ? (job.failedCount > 0 ? '#f59e0b' : '#10b981') : '#334155'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        {isFinished ? (
                            <CheckCircle2 size={16} color={job.failedCount > 0 ? '#f59e0b' : '#10b981'} />
                        ) : (
                            <RefreshCw size={15} className="spin-animation" color="#38bdf8" />
                        )}
                        <span style={{ fontSize: '12.5px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {isFinished
                                ? `Concluído: ${job.deletedCount} excluído(s)`
                                : `Excluindo templates (${job.processed}/${job.total})`}
                        </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                        <button
                            type="button"
                            onClick={onToggleMinimize}
                            title="Expandir janela de progresso"
                            style={{
                                background: '#1e293b',
                                border: '1px solid #334155',
                                color: '#e2e8f0',
                                borderRadius: '6px',
                                padding: '4px 6px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center'
                            }}
                        >
                            <Maximize2 size={13} />
                        </button>
                        {isFinished && (
                            <button
                                type="button"
                                onClick={onClose}
                                title="Fechar"
                                style={{
                                    background: '#1e293b',
                                    border: '1px solid #334155',
                                    color: '#cbd5e1',
                                    borderRadius: '6px',
                                    padding: '4px 6px',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center'
                                }}
                            >
                                <X size={13} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Barra de progresso compacta */}
                <div style={{ width: '100%', height: '6px', background: '#1e293b', borderRadius: '999px', overflow: 'hidden' }}>
                    <div style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: isFinished ? (job.failedCount > 0 ? '#f59e0b' : '#10b981') : '#38bdf8',
                        transition: 'width 250ms ease'
                    }} />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '190px' }}>
                        {isFinished
                            ? (job.failedCount > 0 ? `${job.failedCount} falhou(aram)` : 'Todos processados na Infobip')
                            : (job.currentTemplate || 'Processando...')}
                    </span>
                    <span style={{ fontWeight: 700, color: '#e2e8f0' }}>{pct}%</span>
                </div>
            </div>
        );
    }

    // Modo Expandido: Congela a tela com log em tempo real + botão Minimizar
    return (
        <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
        }}>
            <div style={{
                background: '#ffffff',
                borderRadius: '14px',
                width: '100%',
                maxWidth: '580px',
                maxHeight: '85vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)'
            }}>
                {/* Header */}
                <div style={{
                    padding: '16px 20px',
                    background: isFinished ? '#f0fdf4' : '#fef2f2',
                    borderBottom: `1px solid ${isFinished ? '#bbf7d0' : '#fecaca'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {isFinished ? (
                            <CheckCircle2 size={22} color="#16a34a" />
                        ) : (
                            <RefreshCw size={20} className="spin-animation" color="#dc2626" />
                        )}
                        <div>
                            <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0f172a' }}>
                                {isFinished
                                    ? 'Exclusão Concluída!'
                                    : (job.mode === 'clean_paused' ? 'Removendo Mídia e Excluindo Templates...' : 'Excluindo Templates na Infobip...')}
                            </h3>
                            <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#475569' }}>
                                {isFinished
                                    ? `Processamento finalizado: ${job.deletedCount} excluído(s) e ${job.failedCount} erro(s).`
                                    : 'O processo roda no servidor — você pode minimizar e navegar em outras abas sem cancelar.'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onToggleMinimize}
                        style={{
                            padding: '6px 10px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#334155',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            flexShrink: 0
                        }}
                        title="Minimizar para o canto direito e continuar usando o sistema"
                    >
                        <Minimize2 size={13} />
                        Minimizar
                    </button>
                </div>

                {/* Progress Bar & Counters */}
                <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 700, color: '#1e293b' }}>
                        <span>Progresso: {job.processed} de {job.total} ({pct}%)</span>
                        <div style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
                            <span style={{ color: '#16a34a' }}>✅ {job.deletedCount} excluído(s)</span>
                            {job.failedCount > 0 && <span style={{ color: '#dc2626' }}>❌ {job.failedCount} erro(s)</span>}
                        </div>
                    </div>

                    <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: isFinished ? (job.failedCount > 0 ? '#f59e0b' : '#16a34a') : '#dc2626',
                            transition: 'width 250ms ease'
                        }} />
                    </div>

                    {!isFinished && job.currentTemplate && (
                        <div style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Trash2 size={13} color="#dc2626" />
                            <span>Processando agora: <strong>{job.currentTemplate}</strong></span>
                        </div>
                    )}
                </div>

                {/* Real-time Logs */}
                <div style={{
                    padding: '12px 20px',
                    flex: 1,
                    overflowY: 'auto',
                    background: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    minHeight: '180px'
                }}>
                    {job.logs.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '30px 10px', fontSize: '12.5px', color: '#64748b' }}>
                            Conectando na Infobip e localizando remetentes...
                        </div>
                    ) : (
                        job.logs.map((entry, idx) => (
                            <div
                                key={idx}
                                style={{
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    background: '#ffffff',
                                    border: `1px solid ${entry.ok ? '#bbf7d0' : '#fecaca'}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    fontSize: '12px'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                    {entry.ok ? (
                                        <CheckCircle2 size={14} color="#16a34a" style={{ flexShrink: 0 }} />
                                    ) : (
                                        <AlertTriangle size={14} color="#dc2626" style={{ flexShrink: 0 }} />
                                    )}
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {entry.name}
                                        </div>
                                        <div style={{ fontSize: '11px', color: entry.ok ? '#15803d' : '#b91c1c' }}>
                                            {entry.message}
                                        </div>
                                    </div>
                                </div>
                                <span style={{ fontSize: '10.5px', color: '#94a3b8', flexShrink: 0 }}>{entry.time}</span>
                            </div>
                        ))
                    )}
                </div>

                {/* Footer */}
                <div style={{
                    padding: '12px 20px',
                    borderTop: '1px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '8px'
                }}>
                    {!isFinished ? (
                        <button
                            type="button"
                            onClick={onToggleMinimize}
                            className="btn-secondary"
                            style={{ fontSize: '12.5px', height: '34px', padding: '0 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                            <Minimize2 size={13} />
                            Minimizar para o Canto
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onClose}
                            className="btn-primary"
                            style={{ fontSize: '12.5px', height: '34px', padding: '0 18px' }}
                        >
                            Concluir e Fechar
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

