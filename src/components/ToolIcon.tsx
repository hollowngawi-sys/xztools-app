import {
  AudioLines,
  BookMarked,
  BookOpen,
  Braces,
  Calculator,
  CloudSun,
  Code2,
  CodeXml,
  Compass,
  Dices,
  Download,
  Eraser,
  FileCode2,
  FileSearch,
  FileText,
  Gauge,
  Globe,
  Hash,
  ImagePlus,
  KeyRound,
  Link2,
  ListMusic,
  Lock,
  MessageCircle,
  MessageSquare,
  MessageSquareQuote,
  Music2,
  PlaySquare,
  QrCode,
  Radar,
  RefreshCcw,
  ScanLine,
  Send,
  Settings,
  ShieldAlert,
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
    case 'cekdomain':
      return <Globe className={className} strokeWidth={strokeWidth} />;
    case 'cuaca':
      return <CloudSun className={className} strokeWidth={strokeWidth} />;
    case 'cekip':
      return <Radar className={className} strokeWidth={strokeWidth} />;
    case 'inspectweb':
      return <CodeXml className={className} strokeWidth={strokeWidth} />;
    case 'poster':
      return <ImagePlus className={className} strokeWidth={strokeWidth} />;
    case 'stream':
      return <PlaySquare className={className} strokeWidth={strokeWidth} />;
    case 'jsonformatter':
      return <Braces className={className} strokeWidth={strokeWidth} />;
    case 'base64hash':
      return <Hash className={className} strokeWidth={strokeWidth} />;
    case 'kalkulator':
      return <Calculator className={className} strokeWidth={strokeWidth} />;
    case 'passgen':
      return <KeyRound className={className} strokeWidth={strokeWidth} />;
    case 'removebg':
      return <Eraser className={className} strokeWidth={strokeWidth} />;
    case 'wadirect':
      return <MessageCircle className={className} strokeWidth={strokeWidth} />;
    case 'wheel':
      return <Dices className={className} strokeWidth={strokeWidth} />;
    case 'sec-headers':
      return <ShieldAlert className={className} strokeWidth={strokeWidth} />;
    case 'sslcheck':
      return <ShieldCheck className={className} strokeWidth={strokeWidth} />;
    case 'fake-wa':
      return <MessageSquareQuote className={className} strokeWidth={strokeWidth} />;
    case 'komik':
      return <BookMarked className={className} strokeWidth={strokeWidth} />;
    case 'musik':
      return <ListMusic className={className} strokeWidth={strokeWidth} />;
    case 'pdfstudio':
      return <FileText className={className} strokeWidth={strokeWidth} />;
  }
}
