import type { Language } from '../language';

type WorkplaceCopy = {
  title: (department: string) => string;
  assistant: (department: string) => string;
  workflows: string; loading: string; noWorkflows: string; workflowError: string;
  question: string; send: string; thinking: string; you: string;
  camera: string; photo: string; capture: string; close: string; cameraError: string;
  remove: string; fileError: string; unreadable: string; chatError: string;
  visionError: string; busy: string; expired: string;
};

export const workplaceCopy: Record<Language, WorkplaceCopy> = {
  en: {
    title: (name) => `${name} Main Hub`, assistant: (name) => `${name} AI`,
    workflows: 'Division workflows', loading: 'Loading workflows…',
    noWorkflows: 'No published workflows are available for all factories.', workflowError: 'The workflow list is unavailable.',
    question: 'Ask a question or add an attachment', send: 'Send', thinking: 'Working on your question…', you: 'You',
    camera: 'Camera', photo: 'Upload photo', capture: 'Take photo', close: 'Close camera',
    cameraError: 'Camera unavailable. You can upload a photo instead.',
    remove: 'Remove attachment', fileError: 'Attach up to 3 PDF, Excel, JPEG, PNG or WebP files of 4 MB each.',
    unreadable: 'Could not read the attachment', chatError: 'The assistant could not respond. Try again.',
    visionError: 'Photo analysis is unavailable. Try again later.', busy: 'The assistant is busy. Try again shortly.',
    expired: 'Session expired. Lock the station and sign in again.',
  },
  ms: {
    title: (name) => `Hab Utama ${name}`, assistant: (name) => `AI ${name}`,
    workflows: 'Workflow divisyen', loading: 'Memuatkan workflow…',
    noWorkflows: 'Tiada workflow diterbitkan untuk semua kilang.', workflowError: 'Senarai workflow tidak dapat dimuatkan.',
    question: 'Tanya soalan atau tambah lampiran', send: 'Hantar', thinking: 'Sedang memproses soalan…', you: 'Anda',
    camera: 'Kamera', photo: 'Muat naik foto', capture: 'Ambil foto', close: 'Tutup kamera',
    cameraError: 'Kamera tidak tersedia. Anda boleh muat naik foto.',
    remove: 'Buang lampiran', fileError: 'Lampirkan sehingga 3 fail PDF, Excel, JPEG, PNG atau WebP, maksimum 4 MB setiap fail.',
    unreadable: 'Lampiran tidak dapat dibaca', chatError: 'Ejen tidak dapat menjawab. Cuba lagi.',
    visionError: 'Analisis foto tidak tersedia. Cuba lagi kemudian.', busy: 'Ejen sedang sibuk. Cuba lagi sebentar lagi.',
    expired: 'Sesi tamat. Kunci stesen dan log masuk semula.',
  },
  ko: {
    title: (name) => `${name} 메인 허브`, assistant: (name) => `${name} AI`,
    workflows: '부서 워크플로', loading: '워크플로를 불러오는 중…',
    noWorkflows: '모든 공장에서 사용할 수 있는 게시된 워크플로가 없습니다.', workflowError: '워크플로를 불러올 수 없습니다.',
    question: '질문을 입력하거나 파일을 첨부하세요', send: '보내기', thinking: '답변을 준비하는 중…', you: '나',
    camera: '카메라', photo: '사진 업로드', capture: '사진 촬영', close: '카메라 닫기',
    cameraError: '카메라를 사용할 수 없습니다. 사진을 업로드할 수 있습니다.',
    remove: '첨부 파일 삭제', fileError: '각각 4MB 이하의 PDF, Excel, JPEG, PNG, WebP 파일을 최대 3개 첨부하세요.',
    unreadable: '첨부 파일을 읽을 수 없습니다', chatError: '답변을 가져오지 못했습니다. 다시 시도하세요.',
    visionError: '사진 분석을 사용할 수 없습니다. 나중에 다시 시도하세요.', busy: 'AI가 사용 중입니다. 잠시 후 다시 시도하세요.',
    expired: '세션이 만료되었습니다. 스테이션을 잠그고 다시 로그인하세요.',
  },
  vi: {
    title: (name) => `Trung tâm ${name}`, assistant: (name) => `AI ${name}`,
    workflows: 'Quy trình của bộ phận', loading: 'Đang tải quy trình…',
    noWorkflows: 'Chưa có quy trình được công bố cho tất cả nhà máy.', workflowError: 'Không thể tải danh sách quy trình.',
    question: 'Đặt câu hỏi hoặc đính kèm tệp', send: 'Gửi', thinking: 'Đang xử lý câu hỏi…', you: 'Bạn',
    camera: 'Máy ảnh', photo: 'Tải ảnh lên', capture: 'Chụp ảnh', close: 'Đóng máy ảnh',
    cameraError: 'Không thể mở máy ảnh. Bạn có thể tải ảnh lên.',
    remove: 'Xóa tệp đính kèm', fileError: 'Đính kèm tối đa 3 tệp PDF, Excel, JPEG, PNG hoặc WebP, mỗi tệp tối đa 4 MB.',
    unreadable: 'Không thể đọc tệp đính kèm', chatError: 'Trợ lý không thể trả lời. Hãy thử lại.',
    visionError: 'Không thể phân tích ảnh. Hãy thử lại sau.', busy: 'Trợ lý đang bận. Hãy thử lại sau ít phút.',
    expired: 'Phiên đã hết hạn. Hãy khóa trạm và đăng nhập lại.',
  },
};
