const KEY = 'empty-knight-save-v1';

export class SaveData {
  static load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  static store(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      // Storage can be unavailable (private mode, quota); progress simply is not persisted.
    }
  }

  static clear() {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      // Ignore.
    }
  }

  static exists() {
    return !!this.load();
  }
}
export default SaveData;
