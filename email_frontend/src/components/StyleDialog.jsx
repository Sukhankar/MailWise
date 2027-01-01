import { useEffect, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { MAX_SENDER_NAME_LENGTH, MAX_STYLE_NOTES_LENGTH } from '../style';

export default function StyleDialog({ open, initialStyle, onClose, onSave }) {
  const [senderName, setSenderName] = useState(initialStyle.senderName);
  const [styleNotes, setStyleNotes] = useState(initialStyle.styleNotes);

  useEffect(() => {
    if (open) {
      setSenderName(initialStyle.senderName);
      setStyleNotes(initialStyle.styleNotes);
    }
  }, [open, initialStyle]);

  const handleSave = () => {
    onSave({ senderName, styleNotes });
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>My style</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            fullWidth
            size="small"
            label="Your name"
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
            inputProps={{ maxLength: MAX_SENDER_NAME_LENGTH }}
          />
          <TextField
            fullWidth
            multiline
            rows={4}
            label="How you write"
            value={styleNotes}
            onChange={(e) => setStyleNotes(e.target.value)}
            inputProps={{ maxLength: MAX_STYLE_NOTES_LENGTH }}
            helperText={`${styleNotes.length}/${MAX_STYLE_NOTES_LENGTH} · Example: Keep greetings brief, avoid exclamation marks, sign off with Best.`}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
