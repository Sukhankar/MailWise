import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  CssBaseline,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  ThemeProvider,
  Tooltip,
  Typography,
} from '@mui/material';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import EditNoteIcon from '@mui/icons-material/EditNote';
import HistoryIcon from '@mui/icons-material/History';
import LightModeIcon from '@mui/icons-material/LightMode';
import {
  HEALTH_URL,
  OPTIONS_URL,
  REFINE_STREAM_URL,
  SAMPLE_EMAIL,
  STREAM_URL,
  SUMMARIZE_URL,
  formatErrorWithRef,
} from './constants';
import { addEntry, clearHistory, loadHistory, removeEntry } from './history';
import { loadStyle, saveStyle } from './style';
import { THEME_STORAGE_KEY, getAppTheme, getInitialThemeMode } from './theme';
import { useStreamingRequest } from './useStreamingRequest';
import EmailInput from './components/EmailInput';
import HistoryDrawer from './components/HistoryDrawer';
import OptionsBar from './components/OptionsBar';
import ReplyPanel from './components/ReplyPanel';
import StyleDialog from './components/StyleDialog';
import SummaryPanel from './components/SummaryPanel';

function scrollPanelIfMobile(ref) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  if (!window.matchMedia('(max-width: 899px)').matches) return;
  const el = ref.current;
  if (!el || typeof el.scrollIntoView !== 'function') return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
}

function App() {
  const [themeMode, setThemeMode] = useState(getInitialThemeMode);
  const theme = useMemo(() => getAppTheme(themeMode), [themeMode]);

  const [emailContent, setEmailContent] = useState('');
  const [tone, setTone] = useState('');
  const [length, setLength] = useState('');
  const [intent, setIntent] = useState('');
  const [language, setLanguage] = useState('auto');

  const [generatedReply, setGeneratedReply] = useState('');
  const [refineDraft, setRefineDraft] = useState('');
  const [refining, setRefining] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customInstruction, setCustomInstruction] = useState('');

  const [summaryResult, setSummaryResult] = useState(null);
  const [summarizing, setSummarizing] = useState(false);
  const [replyOptions, setReplyOptions] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowResponse, setSlowResponse] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [leftError, setLeftError] = useState('');
  const [replyError, setReplyError] = useState('');
  const [outOfScopeMessage, setOutOfScopeMessage] = useState('');
  const [copiedOpen, setCopiedOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory());
  const [styleOpen, setStyleOpen] = useState(false);
  const [userStyle, setUserStyle] = useState(() => loadStyle());

  const lastLeftActionRef = useRef(null);
  const lastReplyActionRef = useRef(null);
  const optionsAbortRef = useRef(null);
  const slowTimerRef = useRef(null);
  const replyPanelRef = useRef(null);
  const summaryPanelRef = useRef(null);

  const { stream, stop } = useStreamingRequest();
  const isStreaming = loading || refining;
  const isBusy = isStreaming || summarizing || loadingOptions;

  const clearSlowTimer = useCallback(() => {
    if (slowTimerRef.current !== null) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    setSlowResponse(false);
  }, []);

  const startSlowTimer = useCallback(() => {
    clearSlowTimer();
    slowTimerRef.current = setTimeout(() => {
      slowTimerRef.current = null;
      setSlowResponse(true);
    }, 5000);
  }, [clearSlowTimer]);

  const handleStop = useCallback(() => {
    clearSlowTimer();
    stop();
  }, [clearSlowTimer, stop]);

  useEffect(() => {
    return () => {
      optionsAbortRef.current?.abort();
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
    };
  }, []);

  const toggleTheme = () => {
    setThemeMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (active) setWakingUp(true);
    }, 3000);

    fetch(HEALTH_URL, { signal: controller.signal })
      .then(() => {
        if (active) setWakingUp(false);
      })
      .catch(() => {
        // Ignore initial health check failures; user actions surface real errors
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setWakingUp(false);
      });

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!isStreaming) return;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || historyOpen) return;
      if (document.querySelector('[role="listbox"], [role="dialog"], .MuiPopover-root, .MuiMenu-root')) {
        return;
      }
      handleStop();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStreaming, historyOpen, handleStop]);

  const handleCopy = useCallback(async () => {
    lastReplyActionRef.current = { type: 'copy' };
    setReplyError('');
    try {
      await navigator.clipboard.writeText(generatedReply);
      setCopiedOpen(true);
    } catch {
      setReplyError('Failed to copy to clipboard. Copy the text manually.');
    }
  }, [generatedReply]);

  const handleSubmit = useCallback(async () => {
    optionsAbortRef.current?.abort();
    lastLeftActionRef.current = 'generate';
    setLoading(true);
    setLeftError('');
    setOutOfScopeMessage('');
    setReplyOptions(null);
    setGeneratedReply('');
    scrollPanelIfMobile(replyPanelRef);
    startSlowTimer();

    let accumulated = '';
    try {
      await stream(
        STREAM_URL,
        {
          emailContent,
          tone,
          length,
          intent,
          language,
          ...(userStyle.senderName ? { senderName: userStyle.senderName } : {}),
          ...(userStyle.styleNotes ? { styleNotes: userStyle.styleNotes } : {}),
        },
        {
          onChunk: (text) => {
            clearSlowTimer();
            accumulated += text;
            setGeneratedReply(accumulated);
          },
          onDone: () => {
            setHistoryEntries(
              addEntry({
                kind: 'generate',
                emailContent,
                reply: accumulated,
                options: { tone, length, language, intent },
              }),
            );
          },
          onError: (msg) => setLeftError(msg),
          onOutOfScope: (msg) => setOutOfScopeMessage(msg),
        },
      );
    } finally {
      clearSlowTimer();
      setLoading(false);
    }
  }, [emailContent, tone, length, intent, language, userStyle, stream, startSlowTimer, clearSlowTimer]);

  const handleRefine = useCallback(
    async (action) => {
      if (action === 'custom' && !customInstruction.trim()) {
        setCustomMode(true);
        return;
      }
      lastReplyActionRef.current = { type: 'refine', action };
      setRefining(true);
      setReplyError('');
      setOutOfScopeMessage('');
      setRefineDraft('');
      scrollPanelIfMobile(replyPanelRef);
      startSlowTimer();

      let accumulated = '';
      try {
        await stream(
          REFINE_STREAM_URL,
          {
            originalEmail: emailContent || undefined,
            currentReply: generatedReply,
            action,
            instruction: action === 'custom' ? customInstruction.trim() : undefined,
            language,
            ...(userStyle.senderName ? { senderName: userStyle.senderName } : {}),
            ...(userStyle.styleNotes ? { styleNotes: userStyle.styleNotes } : {}),
          },
          {
            onChunk: (text) => {
              clearSlowTimer();
              accumulated += text;
              setRefineDraft(accumulated);
            },
            onDone: () => {
              setGeneratedReply(accumulated);
              setRefineDraft('');
              setHistoryEntries(
                addEntry({
                  kind: 'refine',
                  emailContent,
                  reply: accumulated,
                  options: { tone, length, language, intent },
                }),
              );
            },
            onError: (msg) => setReplyError(msg),
            onOutOfScope: (msg) => setOutOfScopeMessage(msg),
          },
        );
      } finally {
        clearSlowTimer();
        setRefineDraft('');
        setRefining(false);
      }
    },
    [emailContent, generatedReply, customInstruction, tone, length, language, intent, userStyle, stream, startSlowTimer, clearSlowTimer],
  );

  const handleGenerateOptions = useCallback(async () => {
    optionsAbortRef.current?.abort();
    const controller = new AbortController();
    optionsAbortRef.current = controller;

    lastLeftActionRef.current = 'options';
    setLoadingOptions(true);
    setLeftError('');
    setOutOfScopeMessage('');
    setReplyOptions(null);
    scrollPanelIfMobile(replyPanelRef);
    startSlowTimer();

    try {
      const response = await fetch(OPTIONS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailContent,
          tone,
          length,
          intent,
          language,
          ...(userStyle.senderName ? { senderName: userStyle.senderName } : {}),
          ...(userStyle.styleNotes ? { styleNotes: userStyle.styleNotes } : {}),
        }),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (!response.ok) {
        let message = `Server error (status ${response.status}). Please try again.`;
        let requestId = response.headers.get('X-Request-Id');
        try {
          const errJson = await response.json();
          if (response.status === 422 && errJson?.code === 'out_of_scope' && errJson?.error) {
            if (!controller.signal.aborted) {
              setOutOfScopeMessage(errJson.error);
            }
            return;
          }
          if (errJson?.error) message = errJson.error;
          if (errJson?.requestId) requestId = errJson.requestId;
        } catch {
          // Non-JSON error body
        }
        if (!controller.signal.aborted) {
          setLeftError(formatErrorWithRef(message, requestId));
        }
        return;
      }

      const data = await response.json();
      if (!controller.signal.aborted && Array.isArray(data?.options)) {
        setReplyOptions(data.options);
      }
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      setLeftError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (optionsAbortRef.current === controller) {
        optionsAbortRef.current = null;
        clearSlowTimer();
      }
      setLoadingOptions(false);
    }
  }, [emailContent, tone, length, intent, language, userStyle, startSlowTimer, clearSlowTimer]);

  const handleSelectOption = (optionText) => {
    setGeneratedReply(optionText);
    setReplyOptions(null);
    setReplyError('');
    setHistoryEntries(
      addEntry({
        kind: 'generate',
        emailContent,
        reply: optionText,
        options: { tone, length, language, intent },
      }),
    );
  };

  const handleSummarize = useCallback(async () => {
    optionsAbortRef.current?.abort();
    lastLeftActionRef.current = 'summarize';
    setSummarizing(true);
    setLeftError('');
    setSummaryResult(null);

    try {
      const response = await fetch(SUMMARIZE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailContent }),
      });

      if (!response.ok) {
        let message = `Server error (status ${response.status}). Please try again.`;
        let requestId = response.headers.get('X-Request-Id');
        try {
          const errJson = await response.json();
          if (errJson?.error) message = errJson.error;
          if (errJson?.requestId) requestId = errJson.requestId;
        } catch {
          // Non-JSON error body
        }
        setLeftError(formatErrorWithRef(message, requestId));
        return;
      }

      const data = await response.json();
      setSummaryResult(data);
      setTimeout(() => scrollPanelIfMobile(summaryPanelRef), 0);
    } catch {
      setLeftError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSummarizing(false);
    }
  }, [emailContent]);

  const handleRetryLeft = () => {
    if (lastLeftActionRef.current === 'summarize') {
      handleSummarize();
    } else if (lastLeftActionRef.current === 'options') {
      handleGenerateOptions();
    } else {
      handleSubmit();
    }
  };

  const handleRetryReply = () => {
    const last = lastReplyActionRef.current;
    if (last?.type === 'copy') {
      handleCopy();
    } else if (last?.type === 'refine') {
      handleRefine(last.action);
    }
  };

  const handleRestoreEntry = (entry) => {
    setEmailContent(entry.emailContent);
    setTone(entry.options?.tone ?? '');
    setLength(entry.options?.length ?? '');
    setLanguage(entry.options?.language ?? 'auto');
    setIntent(entry.options?.intent ?? '');
    setGeneratedReply(entry.reply);
    setLeftError('');
    setReplyError('');
    setOutOfScopeMessage('');
    setHistoryOpen(false);
  };

  const displayedReply = refining && refineDraft ? refineDraft : generatedReply;
  const themeLabel = themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Container
        maxWidth="xl"
        sx={{
          minHeight: '100vh',
          height: { md: '100vh' },
          py: 2,
          px: { xs: 2, sm: 3 },
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h5" component="h1">
            MailWise
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center">
            <Tooltip title="My style">
              <IconButton aria-label="My style" onClick={() => setStyleOpen(true)} size="small">
                <EditNoteIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title="History">
              <IconButton aria-label="History" onClick={() => setHistoryOpen(true)} size="small">
                <HistoryIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title={themeLabel}>
              <IconButton aria-label={themeLabel} onClick={toggleTheme} size="small">
                {themeMode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>

        {wakingUp && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Waking up the server — this can take up to a minute on first use
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={3}
          alignItems="stretch"
          sx={{ flex: 1, minHeight: { md: 0 } }}
        >
          <Paper
            variant="outlined"
            sx={{
              flex: 1,
              minHeight: { md: 0 },
              p: 2.5,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <EmailInput
              value={emailContent}
              onChange={setEmailContent}
              onSubmit={handleSubmit}
              onUseSample={() => setEmailContent(SAMPLE_EMAIL)}
              disabled={isBusy}
            />

            <OptionsBar
              tone={tone}
              onToneChange={setTone}
              length={length}
              onLengthChange={setLength}
              language={language}
              onLanguageChange={setLanguage}
              intent={intent}
              onIntentChange={setIntent}
              hasCustomStyle={Boolean(userStyle.senderName || userStyle.styleNotes)}
              onEditStyle={() => setStyleOpen(true)}
            />

            <Stack direction="row" spacing={1.5}>
              <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={!emailContent.trim() || isBusy}
                fullWidth
              >
                {loading ? <CircularProgress size={22} color="inherit" /> : 'Generate reply'}
              </Button>
              <Button
                variant="outlined"
                onClick={handleGenerateOptions}
                disabled={!emailContent.trim() || isBusy}
                sx={{ whiteSpace: 'nowrap' }}
              >
                3 options
              </Button>
              <Button
                variant="outlined"
                onClick={handleSummarize}
                disabled={!emailContent.trim() || isBusy}
              >
                {summarizing ? <CircularProgress size={20} /> : 'Summarize'}
              </Button>
              {isStreaming && (
                <Button variant="outlined" color="error" onClick={handleStop}>
                  Stop
                </Button>
              )}
            </Stack>

            {leftError && (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
                action={
                  <Button color="inherit" size="small" onClick={handleRetryLeft}>
                    Retry
                  </Button>
                }
              >
                {leftError}
              </Alert>
            )}
          </Paper>

          <Box
            sx={{
              flex: 1,
              minHeight: { md: 0 },
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <SummaryPanel
              panelRef={summaryPanelRef}
              summaryResult={summaryResult}
              onClose={() => setSummaryResult(null)}
            />
            <ReplyPanel
              panelRef={replyPanelRef}
              generatedReply={generatedReply}
              displayedReply={displayedReply}
              onReplyChange={setGeneratedReply}
              isStreaming={isStreaming}
              refining={refining}
              slowResponse={slowResponse}
              loadingOptions={loadingOptions}
              replyOptions={replyOptions}
              onSelectOption={handleSelectOption}
              onBackFromOptions={() => setReplyOptions(null)}
              canGenerate={Boolean(emailContent.trim())}
              onCopy={handleCopy}
              onRegenerate={handleSubmit}
              onRefine={handleRefine}
              customMode={customMode}
              onToggleCustomMode={() => setCustomMode((prev) => !prev)}
              customInstruction={customInstruction}
              onCustomInstructionChange={setCustomInstruction}
              replyError={replyError}
              outOfScopeMessage={outOfScopeMessage}
              onRetryReply={lastReplyActionRef.current ? handleRetryReply : null}
            />
          </Box>
        </Stack>

        <HistoryDrawer
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          entries={historyEntries}
          isStreaming={isStreaming}
          onSelectEntry={handleRestoreEntry}
          onDeleteEntry={(id) => setHistoryEntries(removeEntry(id))}
          onClearAll={() => setHistoryEntries(clearHistory())}
        />

        <StyleDialog
          open={styleOpen}
          initialStyle={userStyle}
          onClose={() => setStyleOpen(false)}
          onSave={(nextStyle) => setUserStyle(saveStyle(nextStyle))}
        />

        <Snackbar
          open={copiedOpen}
          autoHideDuration={2500}
          onClose={() => setCopiedOpen(false)}
          message="Copied to clipboard"
        />
      </Container>
    </ThemeProvider>
  );
}

export default App;
