import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { openLink } from '../../services/terminal';
import { Button, Card, Input, Spinner } from '../../ui';
import { saveKey, useAgent } from './store';

const KEYS_URL = 'https://aistudio.google.com/apikey';

/** S6.1: asks for the Gemini API key; the backend validates it before it is stored. */
export function SetupCard() {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const replacing = useAgent((state) => state.editingKey);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError('');
    saveKey(key)
      .then(() => setKey(''))
      .catch((reason: unknown) => setError(String(reason).replace(/^Error: /, '')))
      .finally(() => setBusy(false));
  };

  return (
    <Card className="mt-6 flex flex-col gap-2">
      <form className="flex flex-col gap-2" onSubmit={submit}>
        <div className="flex items-center gap-2 font-medium">
          <KeyRound size={15} /> Connect Gemini
        </div>
        <p className="text-descriptionForeground text-xs">The key is stored in the system keyring and is only used from the backend.</p>
        <Input
          type="password"
          autoComplete="off"
          placeholder="Paste your API key"
          value={key}
          aria-invalid={error ? true : undefined}
          disabled={busy}
          onChange={(event) => setKey(event.target.value)}
        />
        {error && <p className="text-errorForeground text-xs break-words">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="text-textLink-foreground hover:text-textLink-activeForeground text-xs" onClick={() => openLink(KEYS_URL)}>
            Get a key in Google AI Studio
          </button>
          <span className="flex gap-1.5">
            {replacing && <Button onClick={() => useAgent.setState({ editingKey: false })}>Cancel</Button>}
            <Button type="submit" variant="primary" disabled={!key.trim() || busy}>
              {busy && <Spinner size={12} className="text-button-foreground" />} Save key
            </Button>
          </span>
        </div>
      </form>
    </Card>
  );
}
