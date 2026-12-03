window.PC_FIX = {
  senRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'Education, health and care plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 3.51088699954, raw: '3.51088699954' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', sen_provision: 'SEN support / SEN without an EHC plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 13.50994349453, raw: '13.50994349453' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'Independent school', sen_provision: 'Education, health and care plan', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 5.1, raw: '5.1' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'Total', sen_provision: 'Total', hospital_school: 'Total', establishment_type: 'Total' },
      values: { pupil_percent: { n: 0, raw: '0' } } }
  ],
  fsmRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', fsm_breakdown: 'FSM eligible - performance table metric', fsm_eligibility: 'FSM eligible' },
      values: { pupil_percent: { n: 17.2617965564703, raw: '17.2617965564703' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded AP school', fsm_breakdown: 'FSM eligible - performance table metric', fsm_eligibility: 'FSM eligible' },
      values: { pupil_percent: { n: 49.1, raw: '49.1' } } }
  ],
  langRows: [
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'First language known or believed to be English' },
      values: { pupil_count: { n: 79867, raw: '79867' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'First language known or believed to be other than English' },
      values: { pupil_count: { n: 15009, raw: '15009' } } },
    { geographicLevel: 'LA', period: '2025/2026',
      filters: { phase_type_grouping: 'State-funded secondary', first_language: 'Unknown' },
      values: { pupil_count: { n: 513, raw: '513' } } }
  ],
  attendanceRows: [
    { filters: { attendance_reason: 'Overall attendance', education_phase: 'Primary' },
      values: { session_percent: { n: 95.5, raw: '95.5' } } },
    { filters: { attendance_reason: 'Overall absence', education_phase: 'Primary' },
      values: { session_percent: { n: 4.5, raw: '4.5' } } },
    { filters: { attendance_reason: 'All authorised', education_phase: 'Primary' },
      values: { session_percent: { n: 3.19, raw: '3.19' } } },
    { filters: { attendance_reason: 'All unauthorised', education_phase: 'Primary' },
      values: { session_percent: { n: 1.3, raw: '1.3' } } },
    { filters: { attendance_reason: 'Overall attendance', education_phase: 'Special' },
      values: { session_percent: { n: 87.75, raw: '87.75' } } },
    { filters: { attendance_reason: 'Overall attendance', education_phase: 'Secondary' },
      values: { session_percent: { n: null, raw: 'x' } } },
    { filters: { attendance_reason: 'Overall attendance', education_phase: 'All schools' },
      values: { session_percent: { n: 94.09, raw: '94.09' } } }
  ]
};
