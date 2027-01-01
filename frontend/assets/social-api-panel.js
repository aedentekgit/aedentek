import {
  useLiveSync,
  D as toast,
  h as StatusPill,
  vt as Icon,
  b as closeDrawer,
  s as ModalDrawer
} from './ui-D4_WaMI9.js';
import {
  jsx,
  jsxs,
  Fragment,
  useState,
  useEffect,
  wfFetch,
  fetchClientOptions,
  fmtDateTime
} from './workflow-shared.js';

export const SOCIAL_PLATFORM_TABS = [
  { key: 'twitter', label: 'Twitter (X)' },
  { key: 'meta', label: 'Meta (IG & FB)' },
  { key: 'threads', label: 'Threads' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'youtube', label: 'YouTube' }
];

export function SocialApiSettingsPanel({
  clientId: fixedClientId = '',
  clientName: fixedClientName = '',
  allowClientSwitch = false,
  initialClientId = '',
  onSaved = null
}) {
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState(fixedClientId || initialClientId || '');
  const [activePlatform, setActivePlatform] = useState('twitter');
  const [platforms, setPlatforms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [simulatorMode, setSimulatorMode] = useState(true);
  const [formValues, setFormValues] = useState({});
  const [showSecrets, setShowSecrets] = useState({});
  const [testBanner, setTestBanner] = useState(null);

  useEffect(() => {
    if (fixedClientId) {
      setSelectedClientId(fixedClientId);
      return;
    }
    fetchClientOptions().then((list) => {
      setClients(list);
      setSelectedClientId((prev) => {
        if (prev && list.some((c) => c.id === prev || c.clientId === prev)) return prev;
        return initialClientId && initialClientId !== 'ALL' ? initialClientId : (list[0]?.id || '');
      });
    });
  }, [fixedClientId, initialClientId]);

  const loadConfig = async (cid = selectedClientId) => {
    if (!cid) return;
    setLoading(true);
    const res = await wfFetch(`/api/clients/${encodeURIComponent(cid)}/social-apis`);
    setLoading(false);
    if (res.ok && Array.isArray(res.data?.platforms)) {
      setPlatforms(res.data.platforms);
    } else if (!res.ok) {
      toast(res.data?.message || 'Unable to load Social API settings', { icon: 'x' });
    }
  };

  useEffect(() => {
    if (selectedClientId) loadConfig(selectedClientId);
  }, [selectedClientId]);

  useLiveSync(() => {
    if (selectedClientId) loadConfig(selectedClientId);
  }, ['clients', 'social']);

  const currentSpec = platforms.find((p) => p.platform === activePlatform) || null;

  useEffect(() => {
    if (!currentSpec) return;
    setSimulatorMode(currentSpec.simulatorMode !== false);
    setFormValues({ ...(currentSpec.credentials || {}) });
    setShowSecrets({});
    if (currentSpec.lastTestMessage) {
      setTestBanner({
        ok: currentSpec.lastTestOk !== false,
        mode: currentSpec.lastTestMode || currentSpec.effectiveMode,
        message: currentSpec.lastTestMessage,
        at: currentSpec.lastTestedAt
      });
    } else {
      setTestBanner(null);
    }
  }, [activePlatform, currentSpec?.updatedAt, currentSpec?.lastTestedAt, selectedClientId]);

  const activeClientLabel =
    fixedClientName ||
    clients.find((c) => c.id === selectedClientId || c.clientId === selectedClientId)?.name ||
    'Selected Client';

  const missingInForm = (currentSpec?.fields || [])
    .filter((f) => f.required && !String(formValues[f.key] || '').trim())
    .map((f) => f.label);

  const effectivePreviewMode = simulatorMode || missingInForm.length > 0 ? 'simulator' : 'live';

  const handleSave = async (ev) => {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (!selectedClientId) return toast('Select a client first', { icon: 'x' });
    setSaving(true);
    const res = await wfFetch(`/api/clients/${encodeURIComponent(selectedClientId)}/social-apis/${activePlatform}`, {
      method: 'PUT',
      body: JSON.stringify({
        simulatorMode,
        credentials: formValues
      })
    });
    setSaving(false);
    if (res.ok) {
      toast(res.data?.message || 'Social API settings saved', { icon: 'check' });
      await loadConfig(selectedClientId);
      onSaved?.();
    } else {
      toast(res.data?.message || 'Failed to save settings', { icon: 'x' });
    }
  };

  const handleTestConnection = async () => {
    if (!selectedClientId) return toast('Select a client first', { icon: 'x' });
    setTesting(true);
    const res = await wfFetch(`/api/clients/${encodeURIComponent(selectedClientId)}/social-apis/${activePlatform}/test`, {
      method: 'POST',
      body: JSON.stringify({
        simulatorMode,
        credentials: formValues
      })
    });
    setTesting(false);
    const ok = Boolean(res.data?.ok ?? res.ok);
    const banner = {
      ok,
      mode: res.data?.mode || effectivePreviewMode,
      message: res.data?.message || (ok ? 'Connection verified' : 'Connection test failed'),
      at: new Date().toISOString()
    };
    setTestBanner(banner);
    toast(banner.message, { icon: ok ? 'check' : 'warn' });
  };

  return jsxs('div', {
    className: 'acct-stack',
    style: { gap: 14 },
    children: [
      // Client scope selector (only in Calendar global drawer) + Quick 5-platform status pills
      jsxs('div', {
        style: { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' },
        children: [
          allowClientSwitch
            ? jsxs('label', {
                className: 'field',
                style: { minWidth: 230, flex: '1 1 240px', maxWidth: 340 },
                children: [
                  jsx('span', { className: 'field__label', children: 'Client Workspace (Isolated Credentials)' }),
                  jsxs('select', {
                    className: 'select',
                    value: selectedClientId,
                    onChange: (e) => setSelectedClientId(e.target.value),
                    children: clients.length
                      ? clients.map((c) => jsx('option', { key: c.id, value: c.id, children: c.name }))
                      : jsx('option', { value: '', children: 'Loading clients…' })
                  })
                ]
              })
            : jsxs('div', {
                style: { fontSize: 13, color: 'var(--muted)' },
                children: ['Credentials & tokens saved here are strictly isolated to ', jsx('b', { style: { color: 'var(--ink)' }, children: activeClientLabel }), '.']
              }),
          jsxs('div', {
            style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
            children: platforms.map((p) =>
              jsx(StatusPill, {
                key: p.platform,
                tone: p.effectiveMode === 'live' ? 'good' : 'amber',
                children: `${p.platform.toUpperCase()}: ${p.effectiveMode === 'live' ? 'Live' : 'Simulator'}`
              })
            )
          })
        ]
      }),

      // Platform Tabs
      jsxs('div', {
        style: { display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--line)', paddingBottom: 10 },
        children: SOCIAL_PLATFORM_TABS.map((t) =>
          jsx('button', {
            key: t.key,
            type: 'button',
            className: `btn btn--sm ${activePlatform === t.key ? 'btn--primary' : 'btn--ghost'}`,
            onClick: () => setActivePlatform(t.key),
            children: t.label
          })
        )
      }),

      loading && !currentSpec
        ? jsx('div', { style: { padding: 16, fontSize: 13, color: 'var(--muted)' }, children: 'Loading platform configuration…' })
        : currentSpec
        ? jsxs('form', {
            onSubmit: handleSave,
            className: 'acct-stack',
            style: { gap: 12 },
            children: [
              // Header & Simulator Toggle Bar
              jsxs('div', {
                className: 'card',
                style: {
                  padding: 12,
                  background: 'var(--card-2)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10
                },
                children: [
                  jsxs('div', {
                    children: [
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                        children: [
                          jsx('b', { style: { fontSize: 14 }, children: currentSpec.label }),
                          jsx(StatusPill, {
                            tone: effectivePreviewMode === 'live' ? 'good' : 'amber',
                            children: effectivePreviewMode === 'live' ? 'Live Publishing Active' : 'Simulator / Test Mode'
                          })
                        ]
                      }),
                      jsx('div', {
                        style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 },
                        children: `Auth: ${currentSpec.authMethod} · Target platforms: ${currentSpec.postPlatformNames.join(', ')}`
                      })
                    ]
                  }),
                  jsxs('label', {
                    style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
                    children: [
                      jsx('input', {
                        type: 'checkbox',
                        checked: simulatorMode,
                        onChange: (e) => setSimulatorMode(e.target.checked)
                      }),
                      'Simulator / Test Mode'
                    ]
                  })
                ]
              }),

              !simulatorMode && missingInForm.length > 0
                ? jsxs('div', {
                    style: {
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--amber, #d97706)',
                      background: 'rgba(217, 119, 6, 0.08)',
                      fontSize: 12,
                      color: 'var(--ink)'
                    },
                    children: [
                      jsx('b', { children: 'Safety Fallback Active: ' }),
                      `Missing required keys (${missingInForm.join(', ')}). Publishing & tests will stay in Safe Simulator Mode until all required keys are filled.`
                    ]
                  })
                : null,

              // Platform Credential Inputs
              jsxs('div', {
                className: 'form-grid',
                children: (currentSpec.fields || []).map((field) => {
                  const isSecret = Boolean(field.secret);
                  const visible = Boolean(showSecrets[field.key]);
                  const inputType = isSecret && !visible ? 'password' : 'text';
                  return jsxs('label', {
                    key: field.key,
                    className: 'field span-2',
                    children: [
                      jsxs('span', {
                        className: 'field__label',
                        children: [field.label, field.required ? ' *' : '']
                      }),
                      jsxs('div', {
                        style: { display: 'flex', gap: 6, alignItems: 'center' },
                        children: [
                          jsx('input', {
                            type: inputType,
                            className: 'input',
                            style: { flex: 1 },
                            value: formValues[field.key] ?? '',
                            placeholder: field.placeholder || '',
                            autoComplete: 'off',
                            onChange: (e) => {
                              const val = e.target.value;
                              setFormValues((prev) => ({ ...prev, [field.key]: val }));
                            }
                          }),
                          isSecret
                            ? jsx('button', {
                                type: 'button',
                                className: 'btn btn--ghost btn--sm',
                                title: visible ? 'Hide value' : 'Show value',
                                onClick: () => setShowSecrets((prev) => ({ ...prev, [field.key]: !prev[field.key] })),
                                children: jsx(Icon, { name: visible ? 'lock' : 'eye' })
                              })
                            : null
                        ]
                      })
                    ]
                  });
                })
              }),

              // Test Connection diagnostic feedback
              testBanner
                ? jsxs('div', {
                    style: {
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: `1px solid ${testBanner.ok ? 'var(--good, #16a34a)' : 'var(--bad, #dc2626)'}`,
                      background: testBanner.ok ? 'rgba(22, 163, 74, 0.08)' : 'rgba(220, 38, 38, 0.08)',
                      fontSize: 12,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: 8
                    },
                    children: [
                      jsxs('span', {
                        children: [
                          jsx('b', { children: testBanner.ok ? 'Verified: ' : 'Failed: ' }),
                          testBanner.message
                        ]
                      }),
                      testBanner.at
                        ? jsx('span', { style: { color: 'var(--muted)' }, children: fmtDateTime(testBanner.at) })
                        : null
                    ]
                  })
                : null,

              // Action buttons
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
                children: [
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--ghost',
                    disabled: testing || !selectedClientId,
                    onClick: handleTestConnection,
                    children: testing ? 'Testing…' : 'Test Connection'
                  }),
                  jsx('button', {
                    type: 'submit',
                    className: 'btn btn--primary',
                    disabled: saving || !selectedClientId,
                    children: saving ? 'Saving…' : 'Save Settings'
                  })
                ]
              })
            ]
          })
        : null
    ]
  });
}

export function SocialApisDrawer({ initialClientId = '', onSaved = null }) {
  return jsx(ModalDrawer, {
    title: 'Social Media API Integration',
    sub: 'Configure isolated API credentials & Simulator/Live mode per Client.',
    foot: jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Close' }),
    children: jsx(SocialApiSettingsPanel, {
      allowClientSwitch: true,
      initialClientId,
      onSaved
    })
  });
}
