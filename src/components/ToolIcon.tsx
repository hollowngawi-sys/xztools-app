import {
  AudioLines,
  BookOpen,
  Code2,
  Compass,
  Download,
  FileCode2,
  FileSearch,
  Gauge,
  Link2,
  Lock,
  MessageSquare,
  Music2,
  QrCode,
  RefreshCcw,
  ScanLine,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Unlock,
  User,
  Wallet,
  type LucideProps,
} from 'lucide-react';
import type { ToolId } from '../types';

export function ToolIcon({ id, className = 'w-5 h-5', strokeWidth = 1.85 }: { id: ToolId } & LucideProps) {
  switch (id) {
    case 'aichat':
      return <MessageSquare className={className} strokeWidth={strokeWidth} />;
    case 'zxdeploy':
      return <Code2 className={className} strokeWidth={strokeWidth} />;
    case 'mediadl':
      return <Download className={className} strokeWidth={strokeWidth} />;
    case 'shortlink':
      return <Link2 className={className} strokeWidth={strokeWidth} />;
    case 'scanqr':
      return <ScanLine className={className} strokeWidth={strokeWidth} />;
    case 'stiker':
      return <Sparkles className={className} strokeWidth={strokeWidth} />;
    case 'voice':
      return <AudioLines className={className} strokeWidth={strokeWidth} />;
    case 'speedtest':
      return <Gauge className={className} strokeWidth={strokeWidth} />;
    case 'kompas':
      return <Compass className={className} strokeWidth={strokeWidth} />;
    case 'makeqr':
      return <QrCode className={className} strokeWidth={strokeWidth} />;
    case 'qris':
      return <ShieldCheck className={className} strokeWidth={strokeWidth} />;
    case 'inspect':
      return <FileSearch className={className} strokeWidth={strokeWidth} />;
    case 'decode':
      return <Unlock className={className} strokeWidth={strokeWidth} />;
    case 'encrypt':
      return <Lock className={className} strokeWidth={strokeWidth} />;
    case 'convertfile':
      return <FileCode2 className={className} strokeWidth={strokeWidth} />;
    case 'keuangan':
      return <Wallet className={className} strokeWidth={strokeWidth} />;
    case 'kurs':
      return <RefreshCcw className={className} strokeWidth={strokeWidth} />;
    case 'ngl':
      return <Send className={className} strokeWidth={strokeWidth} />;
    case 'suara':
      return <Music2 className={className} strokeWidth={strokeWidth} />;
    case 'quran':
      return <BookOpen className={className} strokeWidth={strokeWidth} />;
    case 'profile':
      return <User className={className} strokeWidth={strokeWidth} />;
    case 'settings':
      return <Settings className={className} strokeWidth={strokeWidth} />;
  }
}
