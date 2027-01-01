import { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { formatRelativeTime } from '../history';

function firstLine(text) {
  const line = String(text ?? '').split('\n').find((l) => l.trim()) || '';
  return line.trim();
}

export default function HistoryDrawer({
  open,
  onClose,
  entries,
  isStreaming,
  onSelectEntry,
  onDeleteEntry,
  onClearAll,
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirmClear = () => {
    setConfirmOpen(false);
    onClearAll();
  };

  return (
    <>
      <Drawer
        anchor="right"
        open={open}
        onClose={onClose}
        PaperProps={{ sx: { width: { xs: '100%', sm: 380 }, display: 'flex', flexDirection: 'column' } }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5 }}>
          <Typography variant="h6" component="h2">
            History
          </Typography>
          <IconButton autoFocus aria-label="Close history" size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
        <Divider />

        <Box sx={{ flex: 1, overflow: 'auto' }}>
          {entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
              Replies you generate will appear here.
            </Typography>
          ) : (
            <>
              <List disablePadding>
                {entries.map((entry) => (
                  <ListItem
                    key={entry.id}
                    disablePadding
                    divider
                    secondaryAction={
                      <IconButton
                        edge="end"
                        aria-label="Delete this entry"
                        size="small"
                        onClick={() => onDeleteEntry(entry.id)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    }
                  >
                    <ListItemButton disabled={isStreaming} onClick={() => onSelectEntry(entry)}>
                      <ListItemText
                        primary={`${formatRelativeTime(entry.createdAt)} · ${entry.kind === 'refine' ? 'Refined' : 'Reply'}`}
                        secondary={
                          <>
                            <Typography
                              component="span"
                              variant="body2"
                              color="text.primary"
                              sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            >
                              {entry.emailPreview || 'New email'}
                            </Typography>
                            <Typography
                              component="span"
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            >
                              {firstLine(entry.reply)}
                            </Typography>
                          </>
                        }
                      />
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 2, py: 1.5 }}>
                Opening an entry replaces what&apos;s on screen.
              </Typography>
            </>
          )}
        </Box>

        <Divider />
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5 }}>
          <Typography variant="caption" color="text.secondary">
            Saved only in this browser.
          </Typography>
          <Button
            size="small"
            color="error"
            disabled={entries.length === 0}
            onClick={() => setConfirmOpen(true)}
          >
            Clear history
          </Button>
        </Stack>
      </Drawer>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>Delete all saved replies?</DialogTitle>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button color="error" onClick={handleConfirmClear}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
