import './App.css';
import { useRef, useState } from 'react';
import Container from '@mui/material/Container';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

const API_URL = import.meta.env.VITE_API_URL;
const STREAM_URL = `${API_URL}/stream`;

const TONES = [
  { value: '', label: 'None' },
  { value: 'professional', label: 'Professional' },
  { value: 'casual', label: 'Casual' },
  { value: 'friendly', label: 'Friendly' },
];

const LENGTHS = [
  { value: '', label: 'Default' },
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'detailed', label: 'Detailed' },
];

const INTENTS = [
  { value: 'accept', label: 'Accept' },
  { value: 'decline', label: 'Decline politely' },
  { value: 'more_info', label: 'Ask for more info' },
  { value: 'follow_up', label: 'Follow up' },
];

function parseSseEvent(rawBlock) {
  let eventName = 'message';
  const dataLines = [];
  for (const line of rawBlock.split('\n')) {
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  return { eventName, data: dataLines.join('\n') };
}

function App() {
  const [emailContent, setEmailContent] = useState('');
  const [tone, setTone] = useState('');
  const [length, setLength] = useState('');
  const [intent, setIntent] = useState('');
  const [generatedReply, setGeneratedReply] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedOpen, setCopiedOpen] = useState(false);
  const abortControllerRef = useRef(null);

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(generatedReply);
    setCopiedOpen(true);
  };

  const handleSubmit = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError('');
    setGeneratedReply('');

    try {
      const response = await fetch(STREAM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailContent, tone, length, intent }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Server error (status ${response.status}). Please try again.`;
        try {
          const errJson = await response.json();
          if (errJson?.error) message = errJson.error;
        } catch {
          // Non-JSON error body; keep status fallback
        }
        setError(message);
        return;
      }

      if (!response.body) {
        setError('Streaming is not supported by this browser.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedCleanly = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const block of parts) {
          if (!block.trim()) continue;
          const { eventName, data } = parseSseEvent(block);
          if (!data) continue;

          if (eventName === 'done') {
            completedCleanly = true;
            return;
          }
          const parsed = JSON.parse(data);
          if (eventName === 'error') {
            completedCleanly = true;
            setError(parsed.error || 'Stream error.');
            return;
          }
          if (parsed.text) {
            setGeneratedReply((prev) => prev + parsed.text);
          }
        }
      }

      if (!completedCleanly) {
        setError('Connection interrupted — the reply may be incomplete.');
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        return;
      }
      setError('Connection interrupted while generating reply.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" component="h1" gutterBottom>
        Email Reply Generator
      </Typography>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="stretch" sx={{ mt: 2 }}>
        <Box sx={{ flex: 1 }}>
          <TextField
            fullWidth
            multiline
            rows={8}
            variant="outlined"
            label="Original Email Content"
            value={emailContent}
            onChange={(e) => setEmailContent(e.target.value)}
            sx={{ mb: 2 }}
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
            <FormControl fullWidth>
              <InputLabel id="tone-label">Tone (Optional)</InputLabel>
              <Select
                labelId="tone-label"
                value={tone}
                label="Tone (Optional)"
                onChange={(e) => setTone(e.target.value)}
              >
                {TONES.map((option) => (
                  <MenuItem key={option.value || 'none'} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth>
              <InputLabel id="length-label">Length (Optional)</InputLabel>
              <Select
                labelId="length-label"
                value={length}
                label="Length (Optional)"
                onChange={(e) => setLength(e.target.value)}
              >
                {LENGTHS.map((option) => (
                  <MenuItem key={option.value || 'default'} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            {INTENTS.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                clickable
                color={intent === item.value ? 'primary' : 'default'}
                variant={intent === item.value ? 'filled' : 'outlined'}
                onClick={() => setIntent((prev) => (prev === item.value ? '' : item.value))}
              />
            ))}
          </Stack>

          <Stack direction="row" spacing={2}>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={!emailContent || loading}
              fullWidth
            >
              {loading ? <CircularProgress size={24} /> : 'Generate Reply'}
            </Button>
            {loading && (
              <Button variant="outlined" color="error" onClick={handleStop}>
                Stop
              </Button>
            )}
          </Stack>

          {error && (
            <Typography color="error" sx={{ mt: 2 }}>
              {error}
            </Typography>
          )}
        </Box>

        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Typography variant="h6" component="h2" gutterBottom>
            Generated Reply
          </Typography>
          <TextField
            fullWidth
            multiline
            rows={10}
            variant="outlined"
            placeholder="Your generated reply will stream here..."
            value={generatedReply}
            onChange={(e) => setGeneratedReply(e.target.value)}
          />
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mt: 1.5 }}
          >
            <Typography variant="caption" color="text.secondary">
              {generatedReply.length} characters
            </Typography>
            <Stack direction="row" spacing={1.5}>
              <Button
                variant="outlined"
                onClick={handleCopy}
                disabled={!generatedReply}
              >
                Copy to Clipboard
              </Button>
              <Button
                variant="outlined"
                onClick={handleSubmit}
                disabled={!emailContent || loading}
              >
                Regenerate
              </Button>
            </Stack>
          </Stack>
        </Box>
      </Stack>

      <Snackbar
        open={copiedOpen}
        autoHideDuration={2500}
        onClose={() => setCopiedOpen(false)}
        message="Copied to clipboard"
      />
    </Container>
  );
}

export default App;
