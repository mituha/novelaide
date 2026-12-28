import type { DropTextContext, DropTextOption, DropTextProvider } from '../../types/dropText';

/**
 * 汎用ドロップ文字列候補レジストリ（エディター非依存）
 * 登録された DropTextProvider 群から、ドロップ対象・ドロップ先に応じた挿入候補を解決する。
 */
export class DropTextRegistry {
  private providers: Map<string, DropTextProvider> = new Map();

  /**
   * プロバイダーを登録
   */
  register(provider: DropTextProvider): void {
    this.providers.set(provider.id, provider);
  }

  /**
   * プロバイダーの登録を解除
   */
  unregister(providerId: string): void {
    this.providers.delete(providerId);
  }

  /**
   * 登録されている全プロバイダーを取得（priority 降順）
   */
  getAllProviders(): DropTextProvider[] {
    return Array.from(this.providers.values()).sort((a, b) => b.priority - a.priority);
  }

  /**
   * コンテキストに対応する全プロバイダーから挿入候補を解決する
   * - priority 降順でソート
   * - insertText が同一の候補は最優先のもののみ残して重複排除
   * - 先頭候補に isDefault = true を保証
   */
  async resolveOptions(context: DropTextContext): Promise<DropTextOption[]> {
    const matchingProviders = this.getAllProviders().filter((p) => {
      try {
        return p.supports(context);
      } catch (err) {
        console.warn(`[DropTextRegistry] supports() error in ${p.id}:`, err);
        return false;
      }
    });

    const collected: DropTextOption[] = [];
    for (const provider of matchingProviders) {
      try {
        const opts = await provider.provideDropOptions(context);
        if (Array.isArray(opts)) {
          collected.push(...opts);
        }
      } catch (err) {
        console.warn(`[DropTextRegistry] provideDropOptions() error in ${provider.id}:`, err);
      }
    }

    // priority 降順ソート（同点時は元の順序を維持）
    const sorted = collected
      .filter((opt) => typeof opt.insertText === 'string' && opt.insertText.length > 0)
      .sort((a, b) => b.priority - a.priority);

    // insertText 単位で重複排除（最優先の候補を採用）
    const seen = new Set<string>();
    const deduped: DropTextOption[] = [];
    for (const opt of sorted) {
      if (!seen.has(opt.insertText)) {
        seen.add(opt.insertText);
        deduped.push({ ...opt, isDefault: false });
      }
    }

    if (deduped.length > 0) {
      deduped[0].isDefault = true;
    }

    return deduped;
  }
}
