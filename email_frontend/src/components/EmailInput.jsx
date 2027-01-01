import { Box, Button, TextField } from '@mui/material';

function getShortcutHint() {
  if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')) {
    return '⌘+Enter to generate';
  }
  return 'Ctrl+Enter to generate';
}

export default function EmailInput({ value, onChange, onSubmit, onUseSample, disabled }) {
  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !disabled && value.trim()) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <Box sx={{ flex: 1, minHeight: { md: 0 }, display: 'flex', flexDirection: 'column', mb: 2 }}>
      <TextField
        fullWidth
        multiline
        minRows={6}
        variant="outlined"
        label="Email"
        placeholder="Paste the message you received or notes for a new email."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        helperText={getShortcutHint()}
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          '& .MuiInputBase-root': {
            flex: 1,
            alignItems: 'flex-start',
          },
          '& textarea': {
            height: '100% !important',
            overflow: 'auto !important',
          },
        }}
      />
      <Box sx={{ mt: 0.5 }}>
        <Button size="small" variant="text" onClick={onUseSample} disabled={disabled}>
          Try sample email
        </Button>
      </Box>
    </Box>
  );
}
