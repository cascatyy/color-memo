import { CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, Plug } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { isBuiltinSettings, settingsForPreset, testAIConnection } from '../services/aiVision';
import { AI_PROVIDER_PRESETS, type AISettings } from '../types/memo';
import { DialogShell } from './DialogShell';

export function ApiSettingsDialog({ settings, onSave, onClose }: {
  settings: AISettings;
  onSave: (settings: AISettings) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const requireGemini = draft.provider === 'gemini';
  const builtin = isBuiltinSettings(draft);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const request = useRef<AbortController | null>(null);
  const savedDrafts = useRef(new Map([[settings.presetId, settings]]));

  useEffect(() => () => request.current?.abort(), []);

  function update(patch: Partial<AISettings>) {
    setDraft(previous => ({ ...previous, ...patch }));
    setStatus(undefined);
  }

  function choosePreset(presetId: AISettings['presetId']) {
    savedDrafts.current.set(draft.presetId, draft);
    update(savedDrafts.current.get(presetId) ?? settingsForPreset(presetId));
    setVisible(false);
  }

  function cleanedSettings(): AISettings {
    return { ...draft, baseUrl: draft.baseUrl.trim(), apiKey: draft.apiKey.trim(), model: draft.model.trim() };
  }

  async function test() {
    if (!formRef.current?.reportValidity()) return;
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setStatus(undefined);
    try {
      await testAIConnection(cleanedSettings(), abort.signal);
      if (!abort.signal.aborted) setStatus({ text: '连接成功，模型已响应。' });
    } catch (error) {
      if (!abort.signal.aborted) setStatus({ text: error instanceof Error ? error.message : '连接失败，请重试。', error: true });
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }

  return <DialogShell title="API 设置" eyebrow={<><KeyRound size={14} /><span>视觉模型</span></>} className="settings-dialog" onClose={onClose}>
    {close => <>
      <div className="dialog-scroll settings-body">
        <p className="muted">已默认内置「千问 3.8 Flash」视觉模型，所有用户开箱即用，无需手动配置 API Key；如需切换自有服务商，可在下方自由更改。</p>
        <form ref={formRef} id={formId} onSubmit={event => {
          event.preventDefault();
          if (busy) return;
          try {
            onSave(cleanedSettings());
            close();
          } catch {
            setStatus({ text: '无法保存设置，请检查浏览器存储权限。', error: true });
          }
        }}>
          <fieldset disabled={busy}>
            <div className="field"><span>服务商</span><div className="provider-options" role="group" aria-label="服务商">
              {(Object.entries(AI_PROVIDER_PRESETS) as [AISettings['presetId'], (typeof AI_PROVIDER_PRESETS)[AISettings['presetId']]][]).map(([id, preset]) =>
                <button type="button" key={id} className="filter-option" aria-pressed={draft.presetId === id} onClick={() => choosePreset(id)}>{preset.label}</button>)}
            </div></div>
            <label className="field">Base URL<input type="url" inputMode="url" value={draft.baseUrl} onChange={event => update({ baseUrl: event.target.value })} readOnly={requireGemini || builtin} required placeholder="https://example.com/v1" /></label>
            {builtin ? (
              <div className="field">
                <span>API Key</span>
                <p className="field-hint">千问通过云端代理连接，无需填写密钥。</p>
              </div>
            ) : (
              <div className="field"><label htmlFor={`${formId}-key`}>API Key</label><div className="password-field">
                <input id={`${formId}-key`} type={visible ? 'text' : 'password'} value={draft.apiKey} autoComplete="off" spellCheck={false} placeholder="输入你的 API Key" onChange={event => update({ apiKey: event.target.value })} />
                <button type="button" className="icon-button" aria-label={visible ? '隐藏密钥' : '显示密钥'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div></div>
            )}
            <label className="field">模型<input value={draft.model} autoComplete="off" spellCheck={false} readOnly={builtin} placeholder="输入支持图片的模型名称" required onChange={event => update({ model: event.target.value })} /></label>
          </fieldset>
        </form>
        <div role="status" className={`dialog-status${status?.error ? ' danger-text' : ''}`}>{status && !status.error && <CheckCircle2 size={15} />}{status?.text}</div>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => void test()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Plug size={16} />}{busy ? '正在测试…' : '测试连接'}</button>
        <button type="submit" form={formId} className="button button-primary" disabled={busy}>保存设置</button>
      </footer>
    </>}
  </DialogShell>;
}
