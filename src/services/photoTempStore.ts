import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ChatItem } from '../types/ai';
import { supabase } from '../lib/supabase';
import type { SavedOrganizationResult } from './supabaseData';
import { assertTodayCheckIn } from './checkInDate';
import {
  loadRemoteAnalyses,
  loadRemoteCheckIns,
  saveRemoteAnalysis,
  saveRemoteCheckIn,
} from './supabaseData';

const CHECK_IN_RECORDS_KEY = 'sorti_check_in_records_v1';
const AI_LATEST_CAPTURE_KEY = 'sorti_ai_latest_capture_v1';
const AI_ANALYSIS_HISTORY_KEY = 'sorti_ai_analysis_history_v1';

export type CheckInRecords = Record<string, string>;
export type AiAnalysisHistoryRecord = {
  id: string;
  createdAt: number;
  photoUri: string | null;
  detectedItems: ChatItem[];
  adviceText: string;
  summary: string;
  organizationResult?: SavedOrganizationResult | null;
};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const stored = await AsyncStorage.getItem(key);
    if (!stored) return fallback;
    return JSON.parse(stored) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

function buildAnalysisSummary(detectedItems: ChatItem[]): string {
  if (detectedItems.length === 0) {
    return '沒有偵測到明確物件';
  }

  return detectedItems
    .map(item => `${item.name}（${item.category}，${item.count}個）`)
    .join('、');
}

export async function loadCheckInRecords(): Promise<CheckInRecords> {
  try {
    const remoteRecords = await loadRemoteCheckIns();
    const displayRecords = Object.fromEntries(
      Object.entries(remoteRecords).map(([date, uri]) => {
        const [year, month, day] = date.split('-').map(Number);
        return [`${year}-${month}-${day}`, uri];
      }),
    );
    await writeJson(CHECK_IN_RECORDS_KEY, displayRecords);
    return displayRecords;
  } catch {
    return readJson<CheckInRecords>(CHECK_IN_RECORDS_KEY, {});
  }
}

export async function saveCheckInRecord(
  recordKey: string,
  photoUri: string,
): Promise<CheckInRecords> {
  assertTodayCheckIn(recordKey);
  const currentRecords = await loadCheckInRecords();
  assertTodayCheckIn(recordKey);
  const [year, month, day] = recordKey.split('-').map(Number);
  const databaseDate = `${year}-${String(month).padStart(2, '0')}-${String(
    day,
  ).padStart(2, '0')}`;
  let storedUri = photoUri;

  try {
    storedUri = await saveRemoteCheckIn(databaseDate, photoUri);
  } catch (error) {
    console.warn('Supabase 打卡同步失敗，暫存於本機', error);
  }

  assertTodayCheckIn(recordKey);
  const nextRecords = {
    ...currentRecords,
    [recordKey]: storedUri,
  };

  await writeJson(CHECK_IN_RECORDS_KEY, nextRecords);
  return nextRecords;
}

export async function loadLatestAiCapture(): Promise<string | null> {
  return AsyncStorage.getItem(AI_LATEST_CAPTURE_KEY);
}

export async function saveLatestAiCapture(photoUri: string): Promise<void> {
  await AsyncStorage.setItem(AI_LATEST_CAPTURE_KEY, photoUri);
}

export async function loadAiAnalysisHistory(): Promise<
  AiAnalysisHistoryRecord[]
> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return [];
  const key = `${AI_ANALYSIS_HISTORY_KEY}:${data.session.user.id}`;
  try {
    const remoteHistory = await loadRemoteAnalyses();
    await writeJson(key, remoteHistory);
    return remoteHistory;
  } catch {
    const history = await readJson<AiAnalysisHistoryRecord[]>(
      key,
      [],
    );
    return [...history].sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function saveAiAnalysisHistoryRecord(input: {
  itemPhotos?: { name: string; category: string; photoUri: string }[];
  photoUri: string | null;
  detectedItems: ChatItem[];
  adviceText: string;
  analysisId?: string;
}): Promise<AiAnalysisHistoryRecord> {
  const currentHistory = await loadAiAnalysisHistory();
  const summary = buildAnalysisSummary(input.detectedItems);
  let nextRecord: AiAnalysisHistoryRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    photoUri: input.photoUri,
    detectedItems: input.detectedItems,
    adviceText: input.adviceText,
    summary,
  };

  try {
    const remoteRecord = await saveRemoteAnalysis({ ...input, summary });
    nextRecord = {
      ...nextRecord,
      id: remoteRecord.id,
      createdAt: remoteRecord.createdAt,
      photoUri: remoteRecord.photoUri || input.photoUri,
    };
  } catch (error) {
    throw error;
  }

  const existing = currentHistory.find(record => record.id === nextRecord.id);
  nextRecord.organizationResult = existing?.organizationResult;
  const nextHistory = [nextRecord, ...currentHistory.filter(record => record.id !== nextRecord.id)].slice(0, 20);
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    await writeJson(`${AI_ANALYSIS_HISTORY_KEY}:${data.session.user.id}`, nextHistory);
  }
  return nextRecord;
}
