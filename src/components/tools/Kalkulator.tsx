import { useCallback, useEffect, useState } from 'react';
import { Delete, History, Trash2 } from 'lucide-react';
import { safeEvaluateExpression } from '../../utils/toolbox';

interface CalcHistoryEntry {
  expr: string;
  result: string;
}

const HISTORY_KEY = 'xztools_calc_history_v1';

export function Kalkulator() {
  const [expr, setExpr] = useState('');
  const [preview, setPreview] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [degMode, setDegMode] = useState(true);
  const [scientific, setScientific] = useState(true);
  const [memory, setMemory] = useState(0);
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as CalcHistoryEntry[]).slice(0, 20) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!expr.trim()) {
      setPreview('0');
      setError(null);
      return;
    }
    try {
      const val = safeEvaluateExpression(expr, degMode);
      setPreview(String(val));
      setError(null);
    } catch {
      // Keep last valid preview while typing incomplete expression
    }
  }, [expr, degMode]);

  const append = useCallback((token: string) => {
    setError(null);
    setExpr((prev) => prev + token);
  }, []);

  const clearAll = useCallback(() => {
    setExpr('');
    setPreview('0');
    setError(null);
  }, []);

  const backspace = useCallback(() => {
    setError(null);
    setExpr((prev) => prev.slice(0, -1));
  }, []);

  const evaluate = useCallback(() => {
    if (!expr.trim()) return;
    try {
      const val = safeEvaluateExpression(expr, degMode);
      const resStr = String(val);
      setPreview(resStr);
      setError(null);
      setHistory((prev) => {
        const next = [{ expr, result: resStr }, ...prev].slice(0, 20);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      setExpr(resStr);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ekspresi tidak valid.');
    }
  }, [expr, degMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9+\-*/().%^]$/.test(e.key)) {
        e.preventDefault();
        append(e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluate();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clearAll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [append, backspace, clearAll, evaluate]);

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore
    }
  };

  const memoryAction = (op: 'MC' | 'MR' | 'M+' | 'M-') => {
    const current = Number(preview) || 0;
    if (op === 'MC') setMemory(0);
    if (op === 'MR') append(String(memory));
    if (op === 'M+') setMemory((m) => m + current);
    if (op === 'M-') setMemory((m) => m - current);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-5 items-start" data-testid="kalkulator-view">
      <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4">
        {/* Top Mode Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setScientific((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                scientific ? 'glass-btn-primary' : 'glass-btn-secondary'
              }`}
            >
              {scientific ? 'Mode Ilmiah' : 'Mode Standar'}
            </button>
            <button
              type="button"
              onClick={() => setDegMode((v) => !v)}
              className="px-3 py-1.5 rounded-lg glass-btn-secondary text-[11px] font-mono"
            >
              {degMode ? 'DEG' : 'RAD'}
            </button>
          </div>
          {memory !== 0 && (
            <span className="text-[11px] font-mono text-[#7fb0ee]">Mem: {memory}</span>
          )}
        </div>

        {/* Display Screen */}
        <div className="neu-well rounded-2xl p-4 sm:p-5 text-right space-y-1 min-h-[112px] flex flex-col justify-end">
          <div className="text-sm font-mono text-[#9aa7bc] break-all min-h-[20px]">
            {expr || '0'}
          </div>
          <div
            className={`font-display text-3xl sm:text-4xl font-bold tabular-nums break-all ${
              error ? 'text-[#ee7784] text-base' : 'text-white'
            }`}
            data-testid="calc-display"
          >
            {error || preview}
          </div>
        </div>

        {/* Memory Row */}
        <div className="grid grid-cols-4 gap-2">
          {(['MC', 'MR', 'M+', 'M-'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => memoryAction(m)}
              className="min-h-[34px] rounded-xl glass-btn-secondary text-xs font-mono"
            >
              {m}
            </button>
          ))}
        </div>

        {/* Scientific Row */}
        {scientific && (
          <div className="grid grid-cols-5 gap-2">
            {[
              { l: 'sin', v: 'sin(' },
              { l: 'cos', v: 'cos(' },
              { l: 'tan', v: 'tan(' },
              { l: 'log', v: 'log(' },
              { l: 'ln', v: 'ln(' },
              { l: '√', v: 'sqrt(' },
              { l: 'x²', v: '^2' },
              { l: 'xʸ', v: '^' },
              { l: 'π', v: 'pi' },
              { l: 'e', v: 'e' },
            ].map((b) => (
              <button
                key={b.l}
                type="button"
                onClick={() => append(b.v)}
                className="min-h-[40px] rounded-xl glass-btn-secondary text-xs font-mono text-[#dce5f3]"
              >
                {b.l}
              </button>
            ))}
          </div>
        )}

        {/* Keypad */}
        <div className="grid grid-cols-4 gap-2.5">
          {[
            { l: 'AC', act: clearAll, cls: 'text-[#ee7784]' },
            { l: '(', act: () => append('('), cls: 'text-[#7fb0ee]' },
            { l: ')', act: () => append(')'), cls: 'text-[#7fb0ee]' },
            { l: '÷', act: () => append('/'), cls: 'text-[#7fb0ee] text-lg' },
            { l: '7', act: () => append('7') },
            { l: '8', act: () => append('8') },
            { l: '9', act: () => append('9') },
            { l: '×', act: () => append('*'), cls: 'text-[#7fb0ee] text-lg' },
            { l: '4', act: () => append('4') },
            { l: '5', act: () => append('5') },
            { l: '6', act: () => append('6') },
            { l: '−', act: () => append('-'), cls: 'text-[#7fb0ee] text-lg' },
            { l: '1', act: () => append('1') },
            { l: '2', act: () => append('2') },
            { l: '3', act: () => append('3') },
            { l: '+', act: () => append('+'), cls: 'text-[#7fb0ee] text-lg' },
            { l: '0', act: () => append('0') },
            { l: '.', act: () => append('.') },
            { l: 'DEL', act: backspace, icon: true },
            { l: '=', act: evaluate, primary: true },
          ].map((btn) => (
            <button
              key={btn.l}
              type="button"
              onClick={btn.act}
              data-testid={btn.l === '=' ? 'calc-equals' : `calc-key-${btn.l}`}
              className={`min-h-[54px] rounded-2xl font-display font-bold text-base flex items-center justify-center transition-all active:scale-95 ${
                btn.primary ? 'glass-btn-primary text-xl' : `glass-btn-secondary ${btn.cls || 'text-white'}`
              }`}
            >
              {btn.icon ? <Delete className="w-5 h-5 text-[#9aa7bc]" /> : btn.l}
            </button>
          ))}
        </div>
      </div>

      {/* History Tape */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-semibold text-sm text-white flex items-center gap-2">
            <History className="w-4 h-4 text-[#7fb0ee]" />
            Riwayat Hitungan
          </h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              className="text-xs text-[#ee7784] hover:underline inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#9aa7bc]">
            Belum ada riwayat perhitungan. Tekan tombol atau ketik langsung dari keyboard.
          </div>
        ) : (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {history.map((item, idx) => (
              <button
                key={`${item.expr}-${idx}`}
                type="button"
                onClick={() => setExpr(item.result)}
                className="w-full text-right neu-well rounded-xl px-3.5 py-2.5 hover:bg-white/[0.06] transition-colors"
              >
                <div className="text-[11px] font-mono text-[#9aa7bc] truncate">{item.expr} =</div>
                <div className="font-display font-bold text-base text-white tabular-nums">{item.result}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
