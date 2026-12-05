const en = {
  title: 'AI Administration', agents: 'Agent registry', assignments: 'Agent assignments',
  catalog: 'DB1 catalog', databases: 'Database assignments', search: 'Search', record: 'Record',
  details: 'Details', edit: 'Edit', save: 'Save changes', cancel: 'Cancel', previous: 'Previous', next: 'Next',
  name: 'Name', description: 'Description', agentType: 'Agent type', parent: 'Parent agent', noParent: 'None',
  agent: 'Agent', scope: 'Factory and division', factory: 'Factory', division: 'Division', role: 'Role',
  database: 'Database name', reason: 'Review note', reviewed: 'Reviewed', draft: 'Draft',
  draftDetails: 'Original draft', version: 'Version', active: 'Active', inactive: 'Inactive',
  saved: 'Changes saved.', invalid: 'Check the values and try again.', conflict: 'This record changed or conflicts with another record. Reload it and try again.',
  error: 'AI administration is unavailable.', empty: 'No matching records.', unknown: 'Object name unavailable',
};

export const adminCopy = {
  en,
  ms: {
    title: 'Pentadbiran AI', agents: 'Daftar ejen', assignments: 'Penugasan ejen', catalog: 'Katalog DB1',
    databases: 'Penetapan pangkalan data', search: 'Cari', record: 'Rekod', details: 'Butiran', edit: 'Sunting',
    save: 'Simpan perubahan', cancel: 'Batal', previous: 'Sebelumnya', next: 'Seterusnya', name: 'Nama', description: 'Penerangan',
    agentType: 'Jenis ejen', parent: 'Ejen induk', noParent: 'Tiada', agent: 'Ejen', scope: 'Kilang dan divisyen',
    factory: 'Kilang', division: 'Divisyen', role: 'Peranan', database: 'Nama pangkalan data', reason: 'Nota semakan',
    reviewed: 'Disemak', draft: 'Draf', draftDetails: 'Draf asal', version: 'Versi', active: 'Aktif', inactive: 'Tidak aktif',
    saved: 'Perubahan disimpan.', invalid: 'Semak nilai dan cuba lagi.', conflict: 'Rekod ini telah berubah atau bercanggah dengan rekod lain. Muat semula dan cuba lagi.',
    error: 'Pentadbiran AI tidak tersedia.', empty: 'Tiada rekod sepadan.', unknown: 'Nama objek tidak tersedia',
  },
  ko: {
    title: 'AI 관리', agents: '에이전트 등록부', assignments: '에이전트 배정', catalog: 'DB1 카탈로그', databases: '데이터베이스 배정',
    search: '검색', record: '레코드', details: '상세 정보', edit: '편집', save: '변경 사항 저장', cancel: '취소', previous: '이전', next: '다음',
    name: '이름', description: '설명', agentType: '에이전트 유형', parent: '상위 에이전트', noParent: '없음', agent: '에이전트',
    scope: '공장 및 부서', factory: '공장', division: '부서', role: '역할', database: '데이터베이스 이름', reason: '검토 메모',
    reviewed: '검토됨', draft: '초안', draftDetails: '원본 초안', version: '버전', active: '활성', inactive: '비활성',
    saved: '변경 사항을 저장했습니다.', invalid: '값을 확인한 후 다시 시도하세요.', conflict: '레코드가 변경되었거나 다른 레코드와 충돌합니다. 다시 불러온 후 시도하세요.',
    error: 'AI 관리 기능을 사용할 수 없습니다.', empty: '일치하는 레코드가 없습니다.', unknown: '개체 이름을 확인할 수 없음',
  },
  vi: {
    title: 'Quản trị AI', agents: 'Danh sách tác nhân', assignments: 'Phân công tác nhân', catalog: 'Danh mục DB1', databases: 'Gán cơ sở dữ liệu',
    search: 'Tìm kiếm', record: 'Bản ghi', details: 'Chi tiết', edit: 'Chỉnh sửa', save: 'Lưu thay đổi', cancel: 'Hủy', previous: 'Trước', next: 'Tiếp',
    name: 'Tên', description: 'Mô tả', agentType: 'Loại tác nhân', parent: 'Tác nhân cấp trên', noParent: 'Không có', agent: 'Tác nhân',
    scope: 'Nhà máy và bộ phận', factory: 'Nhà máy', division: 'Bộ phận', role: 'Vai trò', database: 'Tên cơ sở dữ liệu', reason: 'Ghi chú rà soát',
    reviewed: 'Đã rà soát', draft: 'Bản nháp', draftDetails: 'Bản nháp gốc', version: 'Phiên bản', active: 'Hoạt động', inactive: 'Không hoạt động',
    saved: 'Đã lưu thay đổi.', invalid: 'Kiểm tra giá trị rồi thử lại.', conflict: 'Bản ghi đã thay đổi hoặc bị xung đột. Hãy tải lại rồi thử lại.',
    error: 'Quản trị AI không khả dụng.', empty: 'Không tìm thấy bản ghi phù hợp.', unknown: 'Không tìm thấy tên đối tượng',
  },
} satisfies Record<string, Record<keyof typeof en, string>>;
