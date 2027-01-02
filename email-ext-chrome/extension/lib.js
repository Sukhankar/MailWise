(function (root) {
    const TONES = [
        { value: '', label: 'Default' },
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

    const LANGUAGES = [
        { value: 'auto', label: 'Auto-detect' },
        { value: 'en', label: 'English' },
        { value: 'hi', label: 'Hindi' },
        { value: 'mr', label: 'Marathi' },
        { value: 'es', label: 'Spanish' },
        { value: 'fr', label: 'French' },
        { value: 'de', label: 'German' },
        { value: 'pt', label: 'Portuguese' },
        { value: 'ar', label: 'Arabic' },
        { value: 'ja', label: 'Japanese' },
        { value: 'zh', label: 'Chinese' },
    ];

    const GOALS = [
        { value: '', label: 'None' },
        { value: 'accept', label: 'Accept' },
        { value: 'decline', label: 'Decline politely' },
        { value: 'more_info', label: 'Ask for more info' },
        { value: 'follow_up', label: 'Follow up' },
    ];

    const DEFAULT_SETTINGS = {
        tone: 'professional',
        length: '',
        language: 'auto',
        goal: '',
        senderName: '',
        styleNotes: '',
    };

    const MAX_SENDER_NAME_LENGTH = 60;
    const MAX_STYLE_NOTES_LENGTH = 300;
    const PLACEHOLDER_REGEX = /\[([^[\]\r\n]{1,40})\](?!\()/g;

    const GMAIL_SELECTORS = {
        // Popup compose or popped-out reply dialog container
        composeDialog: '[role="dialog"]',
        // Editable message body inside a compose area
        composeBody: '[role="textbox"][g_editable="true"]',
        // Compose bottom toolbar row; avoids generic [role="toolbar"] and inner .gU.Up
        composeToolbar: '.btC, .aDh',
        // Subject input field inside a compose window
        subjectInput: 'input[name="subjectbox"]',
        // Individual message bodies in an open email thread
        threadMessages: '.a3s.aiL',
        // Quoted parent message inside a reply compose box
        quotedReply: '.gmail_quote',
        // Gmail signature block excluded when reading compose notes
        signature: '.gmail_signature, [data-smartmail="gmail_signature"]',
        // Fallback message or quoted containers when .a3s.aiL is absent
        replyFallback: '.h7, .gmail_quote',
    };

    const MAX_THREAD_MESSAGES = 3;

    function isAllowedValue(options, value) {
        return typeof value === 'string' && options.some((opt) => opt.value === value);
    }

    function mergeSettings(stored) {
        const input = stored && typeof stored === 'object' ? stored : {};
        const senderName = typeof input.senderName === 'string'
            ? input.senderName.trim().slice(0, MAX_SENDER_NAME_LENGTH)
            : DEFAULT_SETTINGS.senderName;
        const styleNotes = typeof input.styleNotes === 'string'
            ? input.styleNotes.trim().slice(0, MAX_STYLE_NOTES_LENGTH)
            : DEFAULT_SETTINGS.styleNotes;
        return {
            tone: isAllowedValue(TONES, input.tone) ? input.tone : DEFAULT_SETTINGS.tone,
            length: isAllowedValue(LENGTHS, input.length) ? input.length : DEFAULT_SETTINGS.length,
            language: isAllowedValue(LANGUAGES, input.language) ? input.language : DEFAULT_SETTINGS.language,
            goal: isAllowedValue(GOALS, input.goal) ? input.goal : DEFAULT_SETTINGS.goal,
            senderName,
            styleNotes,
        };
    }

    function buildGenerateBody(context, { tone, length, language, goal, senderName, styleNotes }) {
        const body = {
            emailContent: context.emailContent,
            mode: context.mode,
            tone,
            length,
            language,
            intent: goal,
        };
        const trimmedName = typeof senderName === 'string' ? senderName.trim() : '';
        if (trimmedName) body.senderName = trimmedName;
        const trimmedStyle = typeof styleNotes === 'string' ? styleNotes.trim() : '';
        if (trimmedStyle) body.styleNotes = trimmedStyle;
        return body;
    }

    function buildRefineBody({ originalEmail, currentReply, action, language, senderName, styleNotes }) {
        const body = {
            currentReply,
            action,
            language,
        };
        if (originalEmail) body.originalEmail = originalEmail;
        const trimmedName = typeof senderName === 'string' ? senderName.trim() : '';
        if (trimmedName) body.senderName = trimmedName;
        const trimmedStyle = typeof styleNotes === 'string' ? styleNotes.trim() : '';
        if (trimmedStyle) body.styleNotes = trimmedStyle;
        return body;
    }

    function createHealthPinger(healthUrl, fetchFn, { intervalMs = 5 * 60 * 1000, nowFn = Date.now } = {}) {
        let lastPingAt = -Infinity;
        return {
            ping() {
                const now = nowFn();
                if (now - lastPingAt < intervalMs) {
                    return false;
                }
                lastPingAt = now;
                Promise.resolve(fetchFn(healthUrl, { method: 'GET', credentials: 'omit' })).catch(() => {});
                return true;
            },
        };
    }

    function findPlaceholders(text) {
        if (typeof text !== 'string' || !text) {
            return [];
        }
        const seen = new Set();
        for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
            if (!match[1].trim()) continue;
            seen.add(match[0]);
        }
        return Array.from(seen);
    }

    function formatPlaceholderNotice(placeholders) {
        if (!Array.isArray(placeholders) || placeholders.length === 0) {
            return '';
        }
        const count = placeholders.length;
        const noun = count === 1 ? 'placeholder' : 'placeholders';
        const listed = placeholders.slice(0, 5).join(', ');
        const extra = count > 5 ? ` and ${count - 5} more` : '';
        return `Fill in ${count} ${noun} before sending: ${listed}${extra}`;
    }

    function formatErrorWithRef(message, requestId) {
        if (!requestId) return message;
        return `${message} (ref: ${String(requestId).slice(0, 8)})`;
    }

    function parseErrorPayload(status, errBody, requestId) {
        if (status === 422 && errBody?.code === 'out_of_scope' && errBody?.error) {
            return { outOfScope: true, message: errBody.error };
        }
        const message = errBody?.error || `Request failed (${status}). Please try again.`;
        return {
            outOfScope: false,
            message: formatErrorWithRef(message, errBody?.requestId || requestId),
        };
    }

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

    function createSseParser() {
        let buffer = '';
        let completedCleanly = false;

        return {
            feed(chunk) {
                buffer += chunk.replace(/\r\n/g, '\n');
                const parts = buffer.split('\n\n');
                buffer = parts.pop() ?? '';

                const events = [];
                for (const block of parts) {
                    if (!block.trim()) continue;
                    const { eventName, data } = parseSseEvent(block);
                    if (!data) continue;

                    if (eventName === 'done') {
                        completedCleanly = true;
                        events.push({ type: 'done' });
                        break;
                    }
                    const parsed = JSON.parse(data);
                    if (eventName === 'error') {
                        completedCleanly = true;
                        events.push({ type: 'error', error: parsed.error || 'Stream error.' });
                        break;
                    }
                    if (eventName === 'out_of_scope') {
                        completedCleanly = true;
                        events.push({ type: 'out_of_scope', message: parsed.message || '' });
                        break;
                    }
                    if (parsed.text) {
                        events.push({ type: 'text', text: parsed.text });
                    }
                }
                return events;
            },
            isCompletedCleanly() {
                return completedCleanly;
            },
        };
    }

    function isDarkBackground(element, win = typeof window !== 'undefined' ? window : null) {
        if (!element || !win || typeof win.getComputedStyle !== 'function') {
            return false;
        }
        let current = element;
        while (current && current.nodeType === 1) {
            const bg = win.getComputedStyle(current).backgroundColor;
            const match = bg && bg.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/);
            if (match) {
                const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
                if (alpha > 0) {
                    const r = Number(match[1]);
                    const g = Number(match[2]);
                    const b = Number(match[3]);
                    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
                    return luminance < 0.5;
                }
            }
            current = current.parentElement;
        }
        return false;
    }

    function findComposeRoot(toolbar, doc = document) {
        const dialog = toolbar.closest(GMAIL_SELECTORS.composeDialog);
        if (dialog) {
            return dialog.querySelector(GMAIL_SELECTORS.composeBody) ? dialog : null;
        }
        let current = toolbar.parentElement;
        while (current && current !== doc.body) {
            if (current.querySelector(GMAIL_SELECTORS.composeBody)) {
                return current;
            }
            current = current.parentElement;
        }
        return null;
    }

    function readThreadMessages(root) {
        const messages = Array.from(root.querySelectorAll(GMAIL_SELECTORS.threadMessages))
            .map((el) => (el.innerText ?? el.textContent ?? '').trim())
            .filter(Boolean);
        if (messages.length > 0) {
            return messages.slice(-MAX_THREAD_MESSAGES).join('\n\n---\n\n');
        }
        const fallback = root.querySelector(GMAIL_SELECTORS.replyFallback);
        return fallback ? (fallback.innerText ?? fallback.textContent ?? '').trim() : '';
    }

    function readComposeNotes(composeRoot) {
        const composeBox = composeRoot.querySelector(GMAIL_SELECTORS.composeBody);
        if (!composeBox) return '';

        const clone = composeBox.cloneNode(true);
        clone.querySelectorAll(`[data-ai-reply="true"], ${GMAIL_SELECTORS.signature}`)
            .forEach((el) => el.remove());
        return (clone.textContent ?? '').trim();
    }

    function buildRequestContext(composeRoot, doc = document) {
        const isDialog = composeRoot.matches(GMAIL_SELECTORS.composeDialog);

        if (!isDialog) {
            // Inline reply lives inside the open thread view
            const threadText = readThreadMessages(doc);
            return {
                emailContent: threadText || 'Reply to this email thread.',
                mode: 'reply',
            };
        }

        const quoted = composeRoot.querySelector(GMAIL_SELECTORS.quotedReply);
        const quotedText = quoted ? (quoted.innerText ?? quoted.textContent ?? '').trim() : '';
        if (quotedText) {
            // Popped-out reply dialog carries its own quoted thread
            return {
                emailContent: quotedText,
                mode: 'reply',
            };
        }

        // New-email dialog with no quoted text: use subject + typed notes, ignoring background thread
        const subjectInput = composeRoot.querySelector(GMAIL_SELECTORS.subjectInput);
        const subject = subjectInput?.value?.trim() || '';
        const notes = readComposeNotes(composeRoot);
        if (!subject && !notes) {
            return null;
        }

        const parts = [];
        if (subject) parts.push(`Subject: ${subject}`);
        if (notes) parts.push(`Notes: ${notes}`);
        return {
            emailContent: parts.join('\n'),
            mode: 'compose',
        };
    }

    function insertGeneratedReply(composeBox, generatedReply, doc = document, options = { dispatchInput: true }) {
        const existing = composeBox.querySelector('[data-ai-reply="true"]');
        if (existing) {
            existing.textContent = generatedReply;
        } else {
            const replyBlock = doc.createElement('div');
            replyBlock.setAttribute('data-ai-reply', 'true');
            replyBlock.style.whiteSpace = 'pre-wrap';
            replyBlock.textContent = generatedReply;
            composeBox.insertBefore(replyBlock, composeBox.firstChild);
        }
        if (options?.dispatchInput !== false) {
            const InputEventCtor = doc.defaultView?.InputEvent || globalThis.InputEvent || Event;
            composeBox.dispatchEvent(new InputEventCtor('input', { bubbles: true }));
        }
    }

    function hasComposeWithoutToolbar(doc = document) {
        return Boolean(doc.querySelector(GMAIL_SELECTORS.composeBody))
            && !doc.querySelector(GMAIL_SELECTORS.composeToolbar);
    }

    const api = {
        TONES,
        LENGTHS,
        LANGUAGES,
        GOALS,
        DEFAULT_SETTINGS,
        MAX_SENDER_NAME_LENGTH,
        MAX_STYLE_NOTES_LENGTH,
        GMAIL_SELECTORS,
        MAX_THREAD_MESSAGES,
        mergeSettings,
        buildGenerateBody,
        buildRefineBody,
        createHealthPinger,
        findPlaceholders,
        formatPlaceholderNotice,
        formatErrorWithRef,
        parseErrorPayload,
        createSseParser,
        isDarkBackground,
        findComposeRoot,
        readThreadMessages,
        readComposeNotes,
        buildRequestContext,
        insertGeneratedReply,
        hasComposeWithoutToolbar,
    };

    root.MailWiseLib = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
