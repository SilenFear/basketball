import { firebaseConfig } from './config.js';
import { changeTournament, demoInProgress } from './tournament.js';

export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.databaseURL);

let services;
async function connect() {
  if (!configured) throw new Error('尚未填入 Firebase 網頁設定。');
  if (!services) {
    services = Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
    ]).then(([appSdk, databaseSdk, authSdk]) => {
      const app = appSdk.initializeApp(firebaseConfig);
      const database = databaseSdk.getDatabase(app);
      return { database, databaseSdk, authSdk, auth: authSdk.getAuth(app) };
    });
  }
  return services;
}

export async function watchTournament({ onData, onConnection, onError }) {
  const { database, databaseSdk: { ref, onValue } } = await connect();
  onValue(ref(database, '.info/connected'), snapshot => onConnection(snapshot.val() === true), onError);
  onValue(ref(database), snapshot => onData(snapshot.val()), onError);
}

export async function watchAuth(onUser, onError) {
  const { auth, authSdk } = await connect();
  authSdk.onAuthStateChanged(auth, onUser, onError);
}

export async function signIn(email, password) {
  const { auth, authSdk } = await connect();
  await authSdk.signInWithEmailAndPassword(auth, email, password);
}

export async function signOut() {
  const { auth, authSdk } = await connect();
  await authSdk.signOut(auth);
}

export async function submitCommand(command) {
  const { auth, database, databaseSdk: { ref, runTransaction, serverTimestamp } } = await connect();
  if (!auth.currentUser) throw new Error('請先登入計分台。');
  let rejection;
  const result = await runTransaction(ref(database), current => {
    try {
      rejection = undefined;
      if (command.type === 'seed') {
        if (Object.keys(current?.events ?? {}).length) throw new Error('賽事已有計分紀錄，請先重設再載入示範進度。');
        return demoInProgress(serverTimestamp());
      }
      return changeTournament(current, command, serverTimestamp());
    } catch (error) {
      rejection = error;
      return undefined;
    }
  }, { applyLocally: false });
  if (!result.committed) throw rejection ?? new Error('資料未儲存，請重試。');
}

export function explainError(error) {
  const messages = {
    'auth/invalid-credential': '電子郵件或密碼不正確。',
    'auth/wrong-password': '密碼不正確。',
    'auth/user-not-found': '找不到這個計分員帳號。',
    'auth/invalid-email': '電子郵件格式錯誤。',
    'auth/user-disabled': '此計分員帳號已停用。',
    'auth/too-many-requests': '登入嘗試過多，請稍後再試。',
    'auth/network-request-failed': '目前無法連到 Firebase，請檢查網路。',
    'auth/operation-not-allowed': 'Firebase 尚未啟用電子郵件／密碼登入。',
    'PERMISSION_DENIED': 'Firebase 拒絕存取，請確認資料庫規則與登入狀態。',
    'permission_denied': 'Firebase 拒絕存取，請確認資料庫規則與登入狀態。',
  };
  if (messages[error.code]) return messages[error.code];
  if (error.code || error instanceof TypeError) return '操作失敗，請確認 Firebase 設定與網路連線。';
  return error.message || '操作失敗，請重試。';
}
