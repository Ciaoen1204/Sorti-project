import React, { useState } from 'react';
import { Image, PermissionsAndroid, Platform, StyleSheet, View } from 'react-native';
import { launchCamera, launchImageLibrary, type Asset } from 'react-native-image-picker';
import { LocalizedText as Text, LocalizedTouchableOpacity as TouchableOpacity } from './LocalizedUI';
import { useTheme } from '../context/ThemeContext';
import { assessOrganizationPhoto } from '../services/aiApi';
import type { OrganizationResult } from '../types/ai';

export default function OrganizationResultCard({ advice, onSave, disabled = false }: {
  advice: string;
  onSave: (uri: string, result: OrganizationResult) => Promise<void>;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const [photo, setPhoto] = useState<Asset | null>(null);
  const [result, setResult] = useState<OrganizationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  async function pick(camera: boolean) {
    setPicking(true);
    setError('');
    try {
      if (camera && Platform.OS === 'android') {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          throw new Error('請允許相機權限，或改從相簿選擇照片。');
        }
      }
      const selection = await (camera ? launchCamera : launchImageLibrary)({
        mediaType: 'photo',
        maxWidth: 1600,
        maxHeight: 1600,
        quality: 0.8,
        assetRepresentationMode: 'compatible',
      });
      if (selection.errorCode) throw new Error(selection.errorMessage || '無法開啟相簿。');
      const selected = selection.assets?.[0];
      if (selected?.uri) {
        setPhoto(selected);
        setResult(null);
        setSaved(false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '照片選取失敗');
    } finally {
      setPicking(false);
    }
  }

  async function submit() {
    if (!photo?.uri || busy) return;
    setBusy(true);
    setError('');
    try {
      setResult(await assessOrganizationPhoto({ uri: photo.uri, type: photo.type }, advice));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '暫時無法評分，請保留照片並重試。');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!photo?.uri || !result || result.score === null || saving || saved) return;
    setSaving(true);
    setError('');
    try {
      await onSave(photo.uri, result);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '無法儲存歷史紀錄，請稍後再試。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.border }]}>
      <Text style={[styles.title, { color: theme.textMain }]}>整理成果</Text>
      <Text style={{ color: theme.textSub }}>整理完成後，拍攝同一個區域，上傳給 Gemini 評分。</Text>
      {photo?.uri && (
        <Image style={styles.photo} source={{ uri: photo.uri }} resizeMode="contain" />
      )}
      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" disabled={busy || picking || saving || disabled} onPress={() => pick(true)} style={[styles.action, { borderColor: theme.border }]}>
          <Text style={{ color: theme.textMain }}>{photo ? '重新拍攝' : '拍攝照片'}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy || picking || saving || disabled} onPress={() => pick(false)} style={[styles.action, { borderColor: theme.border }]}>
          <Text style={{ color: theme.textMain }}>從相簿選擇</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        disabled={!photo || busy || picking || disabled || !!result}
        onPress={submit}
        style={[styles.action, { backgroundColor: theme.primary, borderColor: theme.primary, opacity: !photo || busy || picking || result ? 0.6 : 1 }]}
      >
        <Text style={{ color: theme.onPrimary }}>{busy ? '評分中…' : '上傳並評分'}</Text>
      </TouchableOpacity>
      {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      {result && (
        <View accessibilityLiveRegion="polite" style={styles.result}>
          <Text style={{ color: theme.textMain }}>Gemini 整理評分</Text>
          <Text style={[styles.title, { color: theme.primary }]}>
            {result.score === null ? '照片暫無法評分' : `${result.score} / 100`}
          </Text>
          <Text style={{ color: theme.textMain }}>{result.feedback}</Text>
          {result.score !== null && (
            <TouchableOpacity accessibilityRole="button" disabled={saved || saving || disabled} onPress={save} style={[styles.action, { borderColor: theme.border }]}>
              <Text style={{ color: theme.primary }}>{saved ? '成果已儲存' : saving ? '儲存中…' : '儲存成果'}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  photo: { width: '100%', height: 220, borderRadius: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flexGrow: 1, minHeight: 44, paddingHorizontal: 10, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  error: { color: '#b73838' },
  result: { alignItems: 'flex-start', gap: 8 },
});
