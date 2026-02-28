import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { api } from './src/config/api';

type Sex = 'masculino' | 'feminino' | 'outro';
type DashboardSexFilter = 'all' | Sex;
type Tab = 'patients' | 'appointments' | 'dashboard';

type Patient = {
  id: number;
  name: string;
  phone: string;
  birthDate: string;
  cpf: string;
  rg: string;
  sex: Sex;
};

type Appointment = {
  id: number;
  patientId: number;
  appointmentAt: string;
  notes?: string;
  patientName: string;
  sex: Sex;
};

type DashboardData = {
  totalVisits: number;
};

type PaginatedPatientsResponse = {
  items: Patient[];
  total: number;
  limit: number;
  offset: number;
};

type PaginatedAppointmentsResponse = {
  items: Appointment[];
  total: number;
  limit: number;
  offset: number;
};

type AppointmentsFilters = {
  from: string;
  to: string;
  patientId: string;
};

type AppointmentsQuickFilter = 'all' | 'today' | 'week' | 'month' | 'custom';

const PATIENTS_PAGE_SIZE = 20;
const APPOINTMENTS_PAGE_SIZE = 30;

type PickerTarget =
  | 'patientBirthDate'
  | 'patientDetailsBirthDate'
  | 'appointmentDate'
  | 'appointmentTime'
  | 'appointmentsFilterFrom'
  | 'appointmentsFilterTo'
  | 'dashboardFrom'
  | 'dashboardTo';

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function last30DaysStartIsoDate() {
  const date = new Date();
  date.setDate(date.getDate() - 29);
  return toIsoDate(date);
}

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function toIsoTime(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function startOfWeekMonday(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getQuickAppointmentsRange(filter: AppointmentsQuickFilter): { from: string; to: string } | null {
  const now = new Date();

  if (filter === 'today') {
    const today = toIsoDate(now);
    return { from: today, to: today };
  }

  if (filter === 'week') {
    const start = startOfWeekMonday(now);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }

  if (filter === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }

  return null;
}

function parseIsoDate(value: string) {
  if (!value) return new Date();
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
}

function parseIsoTime(value: string) {
  const current = new Date();
  const [hours, minutes] = value.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return current;
  current.setHours(hours, minutes, 0, 0);
  return current;
}

function formatDateBr(value: string) {
  if (!value) return '';
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return '';
  return `${day}/${month}/${year}`;
}

function formatTimeBr(value: string) {
  if (!value) return '';
  const [hour, minute] = value.split(':');
  if (!hour || !minute) return '';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

function formatDateTimeBr(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [showPatientModal, setShowPatientModal] = useState(false);
  const [showPatientDetailsModal, setShowPatientDetailsModal] = useState(false);
  const [isEditingPatientDetails, setIsEditingPatientDetails] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsSearch, setPatientsSearch] = useState('');
  const [patientsOffset, setPatientsOffset] = useState(0);
  const [patientsTotal, setPatientsTotal] = useState(0);
  const [loadingPatientsPage, setLoadingPatientsPage] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [appointmentsOffset, setAppointmentsOffset] = useState(0);
  const [appointmentsTotal, setAppointmentsTotal] = useState(0);
  const [loadingAppointmentsPage, setLoadingAppointmentsPage] = useState(false);
  const [appointmentsQuickFilter, setAppointmentsQuickFilter] = useState<AppointmentsQuickFilter>('all');
  const [appointmentsFilters, setAppointmentsFilters] = useState<AppointmentsFilters>({ from: '', to: '', patientId: '' });
  const [appointmentFilterPatientSearch, setAppointmentFilterPatientSearch] = useState('');
  const [appointmentFilterPatientResults, setAppointmentFilterPatientResults] = useState<Patient[]>([]);

  const [patientForm, setPatientForm] = useState({
    name: '',
    phone: '',
    birthDate: '',
    cpf: '',
    rg: '',
    sex: 'masculino' as Sex,
  });

  const [patientDetailsForm, setPatientDetailsForm] = useState({
    name: '',
    phone: '',
    birthDate: '',
    cpf: '',
    rg: '',
    sex: 'outro' as Sex,
  });

  const [appointmentForm, setAppointmentForm] = useState({
    patientId: '',
    appointmentDate: '',
    appointmentTime: '',
    notes: '',
  });
  const [appointmentPatientSearch, setAppointmentPatientSearch] = useState('');
  const [appointmentPatientResults, setAppointmentPatientResults] = useState<Patient[]>([]);

  const [dashboardFilters, setDashboardFilters] = useState({
    from: last30DaysStartIsoDate(),
    to: todayIsoDate(),
    sex: 'all' as DashboardSexFilter,
  });
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState<'date' | 'time'>('date');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>('patientBirthDate');
  const [pickerValue, setPickerValue] = useState(new Date());

  const filteredAppointmentPatients = useMemo(() => appointmentPatientResults, [appointmentPatientResults]);

  const loadPatientsPage = async ({
    search,
    offset,
    append,
  }: {
    search: string;
    offset: number;
    append: boolean;
  }) => {
    setLoadingPatientsPage(true);

    try {
      const params = new URLSearchParams({
        search,
        limit: String(PATIENTS_PAGE_SIZE),
        offset: String(offset),
      });

      const data = await api<PaginatedPatientsResponse>(`/patients?${params.toString()}`);

      setPatients((previous) => (append ? [...previous, ...data.items] : data.items));
      setPatientsOffset(data.offset);
      setPatientsTotal(data.total);
    } finally {
      setLoadingPatientsPage(false);
    }
  };

  const loadAppointmentsPage = async ({
    offset,
    append,
    filters,
  }: {
    offset: number;
    append: boolean;
    filters?: AppointmentsFilters;
  }) => {
    setLoadingAppointmentsPage(true);

    try {
      const activeFilters = filters ?? appointmentsFilters;
      const params = new URLSearchParams({
        limit: String(APPOINTMENTS_PAGE_SIZE),
        offset: String(offset),
      });

      if (activeFilters.from) {
        params.set('from', `${activeFilters.from}T00:00:00`);
      }

      if (activeFilters.to) {
        params.set('to', `${activeFilters.to}T23:59:59`);
      }

      if (activeFilters.patientId) {
        params.set('patientId', activeFilters.patientId);
      }

      const data = await api<PaginatedAppointmentsResponse>(`/appointments?${params.toString()}`);

      setAppointments((previous) => (append ? [...previous, ...data.items] : data.items));
      setAppointmentsOffset(data.offset);
      setAppointmentsTotal(data.total);
    } finally {
      setLoadingAppointmentsPage(false);
    }
  };

  const loadDashboard = async () => {
    const params = new URLSearchParams({
      from: dashboardFilters.from,
      to: dashboardFilters.to,
      sex: dashboardFilters.sex,
    });
    const data = await api<DashboardData>(`/dashboard?${params.toString()}`);
    setDashboardData(data);
  };

  const loadInitial = async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadPatientsPage({ search: '', offset: 0, append: false }),
        loadAppointmentsPage({ offset: 0, append: false }),
        loadDashboard(),
      ]);
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao carregar dados');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    const term = appointmentPatientSearch.trim();

    if (!showAppointmentModal || !term) {
      setAppointmentPatientResults([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          search: term,
          limit: '30',
          offset: '0',
        });
        const response = await api<PaginatedPatientsResponse>(`/patients?${params.toString()}`);
        setAppointmentPatientResults(response.items);
      } catch {
        setAppointmentPatientResults([]);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [appointmentPatientSearch, showAppointmentModal]);

  useEffect(() => {
    const term = appointmentFilterPatientSearch.trim();

    if (tab !== 'appointments' || !term) {
      setAppointmentFilterPatientResults([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          search: term,
          limit: '20',
          offset: '0',
        });
        const response = await api<PaginatedPatientsResponse>(`/patients?${params.toString()}`);
        setAppointmentFilterPatientResults(response.items);
      } catch {
        setAppointmentFilterPatientResults([]);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [appointmentFilterPatientSearch, tab]);

  const createPatient = async (): Promise<boolean> => {
    if (!patientForm.name.trim()) {
      Alert.alert('Validação', 'O nome do paciente é obrigatório.');
      return false;
    }

    setLoading(true);
    try {
      await api('/patients', {
        method: 'POST',
        body: JSON.stringify(patientForm),
      });
      setPatientForm({ name: '', phone: '', birthDate: '', cpf: '', rg: '', sex: 'masculino' });
      await loadPatientsPage({ search: patientsSearch.trim(), offset: 0, append: false });
      Alert.alert('Sucesso', 'Paciente cadastrado.');
      return true;
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao cadastrar paciente');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createAppointment = async (): Promise<boolean> => {
    if (!appointmentForm.patientId || !appointmentForm.appointmentDate || !appointmentForm.appointmentTime) {
      Alert.alert('Validação', 'Selecione paciente, data e hora.');
      return false;
    }

    setLoading(true);
    try {
      await api('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: Number(appointmentForm.patientId),
          appointmentAt: `${appointmentForm.appointmentDate}T${appointmentForm.appointmentTime}:00`,
          notes: appointmentForm.notes,
        }),
      });
      setAppointmentForm({ patientId: '', appointmentDate: '', appointmentTime: '', notes: '' });
      await loadAppointmentsPage({ offset: 0, append: false });
      Alert.alert('Sucesso', 'Consulta agendada.');
      return true;
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao agendar consulta');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const openPatientDetails = (patient: Patient) => {
    setSelectedPatientId(patient.id);
    setPatientDetailsForm({
      name: patient.name,
      phone: patient.phone || '',
      birthDate: patient.birthDate || '',
      cpf: patient.cpf || '',
      rg: patient.rg || '',
      sex: patient.sex || 'outro',
    });
    setIsEditingPatientDetails(false);
    setShowPatientDetailsModal(true);
  };

  const savePatientDetails = async (): Promise<boolean> => {
    if (!selectedPatientId) {
      Alert.alert('Erro', 'Paciente inválido.');
      return false;
    }

    if (!patientDetailsForm.name.trim()) {
      Alert.alert('Validação', 'O nome do paciente é obrigatório.');
      return false;
    }

    setLoading(true);
    try {
      await api(`/patients/${selectedPatientId}`, {
        method: 'PUT',
        body: JSON.stringify(patientDetailsForm),
      });

      await loadPatientsPage({ search: patientsSearch.trim(), offset: 0, append: false });
      Alert.alert('Sucesso', 'Paciente atualizado.');
      setIsEditingPatientDetails(false);
      return true;
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao atualizar paciente');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const setAppointmentNow = () => {
    const now = new Date();
    setAppointmentForm((prev) => ({
      ...prev,
      appointmentDate: toIsoDate(now),
      appointmentTime: toIsoTime(now),
    }));
  };

  const completeScheduledAppointment = async (appointmentId: number) => {
    setLoading(true);
    try {
      await api('/visits/from-appointment', {
        method: 'POST',
        body: JSON.stringify({ appointmentId }),
      });
      await Promise.all([loadAppointmentsPage({ offset: 0, append: false }), loadDashboard()]);
      Alert.alert('Sucesso', 'Atendimento agendado concluído.');
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao concluir atendimento');
    } finally {
      setLoading(false);
    }
  };

  const refreshDashboard = async () => {
    setLoading(true);
    try {
      await loadDashboard();
    } catch (error) {
      Alert.alert('Erro', error instanceof Error ? error.message : 'Falha ao carregar dashboard');
    } finally {
      setLoading(false);
    }
  };

  const openPicker = (target: PickerTarget) => {
    setPickerTarget(target);

    if (target === 'appointmentTime') {
      setPickerMode('time');
      setPickerValue(parseIsoTime(appointmentForm.appointmentTime));
    } else {
      setPickerMode('date');
      if (target === 'patientBirthDate') setPickerValue(parseIsoDate(patientForm.birthDate));
      if (target === 'patientDetailsBirthDate') setPickerValue(parseIsoDate(patientDetailsForm.birthDate));
      if (target === 'appointmentDate') setPickerValue(parseIsoDate(appointmentForm.appointmentDate));
      if (target === 'appointmentsFilterFrom') setPickerValue(parseIsoDate(appointmentsFilters.from));
      if (target === 'appointmentsFilterTo') setPickerValue(parseIsoDate(appointmentsFilters.to));
      if (target === 'dashboardFrom') setPickerValue(parseIsoDate(dashboardFilters.from));
      if (target === 'dashboardTo') setPickerValue(parseIsoDate(dashboardFilters.to));
    }

    setPickerVisible(true);
  };

  const handlePickerChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'dismissed' || !selectedDate) {
      setPickerVisible(false);
      return;
    }

    if (pickerTarget === 'patientBirthDate') setPatientForm((prev) => ({ ...prev, birthDate: toIsoDate(selectedDate) }));
    if (pickerTarget === 'patientDetailsBirthDate') {
      setPatientDetailsForm((prev) => ({ ...prev, birthDate: toIsoDate(selectedDate) }));
    }
    if (pickerTarget === 'appointmentDate') {
      setAppointmentForm((prev) => ({ ...prev, appointmentDate: toIsoDate(selectedDate) }));
    }
    if (pickerTarget === 'appointmentTime') {
      setAppointmentForm((prev) => ({ ...prev, appointmentTime: toIsoTime(selectedDate) }));
    }
    if (pickerTarget === 'appointmentsFilterFrom') {
      setAppointmentsQuickFilter('custom');
      setAppointmentsFilters((prev) => ({ ...prev, from: toIsoDate(selectedDate) }));
    }
    if (pickerTarget === 'appointmentsFilterTo') {
      setAppointmentsQuickFilter('custom');
      setAppointmentsFilters((prev) => ({ ...prev, to: toIsoDate(selectedDate) }));
    }
    if (pickerTarget === 'dashboardFrom') setDashboardFilters((prev) => ({ ...prev, from: toIsoDate(selectedDate) }));
    if (pickerTarget === 'dashboardTo') setDashboardFilters((prev) => ({ ...prev, to: toIsoDate(selectedDate) }));

    setPickerVisible(false);
  };

  const applyPatientsSearch = async () => {
    await loadPatientsPage({ search: patientsSearch.trim(), offset: 0, append: false });
  };

  const loadMorePatients = async () => {
    if (loadingPatientsPage) {
      return;
    }

    const nextOffset = patientsOffset + PATIENTS_PAGE_SIZE;
    if (patients.length >= patientsTotal) {
      return;
    }

    await loadPatientsPage({
      search: patientsSearch.trim(),
      offset: nextOffset,
      append: true,
    });
  };

  const loadMoreAppointments = async () => {
    if (loadingAppointmentsPage) {
      return;
    }

    const nextOffset = appointmentsOffset + APPOINTMENTS_PAGE_SIZE;
    if (appointments.length >= appointmentsTotal) {
      return;
    }

    await loadAppointmentsPage({
      offset: nextOffset,
      append: true,
    });
  };

  const applyAppointmentsFilters = async () => {
    await loadAppointmentsPage({
      offset: 0,
      append: false,
      filters: appointmentsFilters,
    });
  };

  const clearAppointmentsFilters = async () => {
    const cleared: AppointmentsFilters = { from: '', to: '', patientId: '' };
    setAppointmentsQuickFilter('all');
    setAppointmentsFilters(cleared);
    setAppointmentFilterPatientSearch('');
    setAppointmentFilterPatientResults([]);

    await loadAppointmentsPage({
      offset: 0,
      append: false,
      filters: cleared,
    });
  };

  const applyQuickAppointmentsFilter = async (filter: AppointmentsQuickFilter) => {
    if (filter === 'all') {
      await clearAppointmentsFilters();
      return;
    }

    const range = getQuickAppointmentsRange(filter);
    if (!range) {
      return;
    }

    const nextFilters: AppointmentsFilters = {
      ...appointmentsFilters,
      from: range.from,
      to: range.to,
    };

    setAppointmentsQuickFilter(filter);
    setAppointmentsFilters(nextFilters);

    await loadAppointmentsPage({
      offset: 0,
      append: false,
      filters: nextFilters,
    });
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.pageContainer}>

        <View style={styles.header}>
          <Text style={styles.title}>Agendamento de consultas</Text>
          <Text style={styles.subtitle}>Feito por Leonardo Worm</Text>
        </View>

        <View style={styles.navBar}>
          <View style={styles.tabRow}>
            <TabButton label="Dashboard" active={tab === 'dashboard'} onPress={() => setTab('dashboard')} />
            <TabButton label="Pacientes" active={tab === 'patients'} onPress={() => setTab('patients')} />
            <TabButton
              label="Agendamentos"
              active={tab === 'appointments'}
              onPress={() => setTab('appointments')}
            />
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
        {tab === 'patients' && (
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.cardTitle}>Pacientes</Text>
              <Pressable style={styles.secondaryButton} onPress={() => setShowPatientModal(true)}>
                <Text style={styles.secondaryButtonText}>Novo</Text>
              </Pressable>
            </View>

            <LabeledInput
              label="Pesquisar paciente (nome, CPF, RG ou telefone)"
              value={patientsSearch}
              onChangeText={setPatientsSearch}
            />
            <Pressable style={styles.secondaryButton} onPress={applyPatientsSearch}>
              <Text style={styles.secondaryButtonText}>Pesquisar</Text>
            </Pressable>

            <Text style={styles.sectionTitle}>Pacientes cadastrados</Text>
            {patients.map((patient) => (
              <Pressable key={patient.id} style={styles.itemRow} onPress={() => openPatientDetails(patient)}>
                <Text style={styles.itemTitle}>{patient.name}</Text>
                <Text style={styles.itemMeta}>
                  CPF: {patient.cpf} • Sexo: {patient.sex}
                </Text>
              </Pressable>
            ))}

            <Text style={styles.itemMeta}>Exibindo {patients.length} de {patientsTotal} pacientes</Text>

            {patients.length < patientsTotal && (
              <Pressable style={styles.secondaryButton} onPress={loadMorePatients}>
                <Text style={styles.secondaryButtonText}>{loadingPatientsPage ? 'Carregando...' : 'Carregar mais'}</Text>
              </Pressable>
            )}
          </View>
        )}

        {tab === 'appointments' && (
          <View style={styles.card}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.cardTitle}>Agendamento de Consultas</Text>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  setAppointmentPatientSearch('');
                  setAppointmentPatientResults([]);
                  setShowAppointmentModal(true);
                }}
              >
                <Text style={styles.secondaryButtonText}>Novo</Text>
              </Pressable>
            </View>

            <Text style={styles.label}>Filtros rápidos</Text>
            <View style={styles.segmentRow}>
              <Chip
                label="Hoje"
                selected={appointmentsQuickFilter === 'today'}
                onPress={() => {
                  void applyQuickAppointmentsFilter('today');
                }}
              />
              <Chip
                label="Esta semana"
                selected={appointmentsQuickFilter === 'week'}
                onPress={() => {
                  void applyQuickAppointmentsFilter('week');
                }}
              />
              <Chip
                label="Este mês"
                selected={appointmentsQuickFilter === 'month'}
                onPress={() => {
                  void applyQuickAppointmentsFilter('month');
                }}
              />
            </View>

            <PickerField
              label="Período inicial"
              value={formatDateBr(appointmentsFilters.from)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('appointmentsFilterFrom')}
            />
            <PickerField
              label="Período final"
              value={formatDateBr(appointmentsFilters.to)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('appointmentsFilterTo')}
            />

            <LabeledInput
              label="Pesquisar cliente (nome, CPF, RG)"
              value={appointmentFilterPatientSearch}
              onChangeText={(value) => {
                setAppointmentFilterPatientSearch(value);
                setAppointmentsQuickFilter('custom');
                if (!value.trim()) {
                  setAppointmentsFilters((prev) => ({ ...prev, patientId: '' }));
                }
              }}
            />

            {appointmentFilterPatientSearch.trim().length > 0 && (
              <SimpleSelect
                label="Selecionar cliente"
                value={appointmentsFilters.patientId}
                options={appointmentFilterPatientResults.map((patient) => ({
                  value: String(patient.id),
                  label: `${patient.name} • CPF: ${patient.cpf || '-'} • RG: ${patient.rg || '-'}`,
                }))}
                onChange={(value) => {
                  const selected = appointmentFilterPatientResults.find((patient) => String(patient.id) === value);
                  setAppointmentsFilters((prev) => ({ ...prev, patientId: value }));
                  if (selected) {
                    setAppointmentFilterPatientSearch(selected.name);
                  }
                }}
              />
            )}

            <View style={styles.modalActions}>
              <Pressable style={[styles.secondaryButton, styles.modalActionSecondary]} onPress={() => {
                void clearAppointmentsFilters();
              }}>
                <Text style={styles.secondaryButtonText}>Limpar filtros</Text>
              </Pressable>
              <ActionButton label="Aplicar filtros" style={styles.modalActionPrimary} onPress={() => {
                setAppointmentsQuickFilter('custom');
                void applyAppointmentsFilters();
              }} />
            </View>

            <Text style={styles.sectionTitle}>Consultas agendadas</Text>
            {appointments.map((appt) => (
              <View key={appt.id} style={styles.itemRow}>
                <Text style={styles.itemTitle}>{appt.patientName}</Text>
                <Text style={styles.itemMeta}>{formatDateTimeBr(appt.appointmentAt)}</Text>
                <Pressable style={styles.smallButton} onPress={() => completeScheduledAppointment(appt.id)}>
                  <Text style={styles.smallButtonText}>Concluir</Text>
                </Pressable>
              </View>
            ))}

            <Text style={styles.itemMeta}>Exibindo {appointments.length} de {appointmentsTotal} agendamentos</Text>

            {appointments.length < appointmentsTotal && (
              <Pressable style={styles.secondaryButton} onPress={loadMoreAppointments}>
                <Text style={styles.secondaryButtonText}>
                  {loadingAppointmentsPage ? 'Carregando...' : 'Carregar mais'}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {tab === 'dashboard' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dashboard de Atendimentos</Text>

            <PickerField
              label="Período inicial"
              value={formatDateBr(dashboardFilters.from)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('dashboardFrom')}
            />
            <PickerField
              label="Período final"
              value={formatDateBr(dashboardFilters.to)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('dashboardTo')}
            />

            <Text style={styles.label}>Filtro por sexo</Text>
            <View style={styles.segmentRow}>
              {(['all', 'masculino', 'feminino', 'outro'] as DashboardSexFilter[]).map((sex) => (
                <Chip
                  key={sex}
                  label={sex === 'all' ? 'todos' : sex}
                  selected={dashboardFilters.sex === sex}
                  onPress={() => setDashboardFilters((prev) => ({ ...prev, sex }))}
                />
              ))}
            </View>

            <ActionButton label="Aplicar filtro" onPress={refreshDashboard} />

            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Quantidade de atendimentos</Text>
              <Text style={styles.metricValue}>{dashboardData?.totalVisits ?? 0}</Text>
            </View>
          </View>
        )}
        </ScrollView>
      </View>

      <Modal visible={showPatientModal} animationType="fade" transparent onRequestClose={() => setShowPatientModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Novo paciente</Text>

            <LabeledInput
              label="Nome"
              value={patientForm.name}
              onChangeText={(value) => setPatientForm((prev) => ({ ...prev, name: value }))}
            />
            <LabeledInput
              label="Telefone"
              value={patientForm.phone}
              onChangeText={(value) => setPatientForm((prev) => ({ ...prev, phone: value }))}
            />
            <PickerField
              label="Data de nascimento"
              value={formatDateBr(patientForm.birthDate)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('patientBirthDate')}
            />
            <LabeledInput
              label="CPF"
              value={patientForm.cpf}
              onChangeText={(value) => setPatientForm((prev) => ({ ...prev, cpf: value }))}
            />
            <LabeledInput
              label="RG"
              value={patientForm.rg}
              onChangeText={(value) => setPatientForm((prev) => ({ ...prev, rg: value }))}
            />

            <Text style={styles.label}>Sexo</Text>
            <View style={styles.segmentRow}>
              {(['masculino', 'feminino', 'outro'] as Sex[]).map((sex) => (
                <Chip
                  key={sex}
                  label={sex}
                  selected={patientForm.sex === sex}
                  onPress={() => setPatientForm((prev) => ({ ...prev, sex }))}
                />
              ))}
            </View>

            <View style={styles.modalActions}>
              <Pressable style={[styles.secondaryButton, styles.modalActionSecondary]} onPress={() => setShowPatientModal(false)}>
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
              <ActionButton
                label="Salvar"
                style={styles.modalActionPrimary}
                onPress={async () => {
                  const saved = await createPatient();
                  if (saved) {
                    setShowPatientModal(false);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showPatientDetailsModal}
        animationType="fade"
        transparent
        onRequestClose={() => setShowPatientDetailsModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Detalhes do paciente</Text>

            <LabeledInput
              label="Nome"
              value={patientDetailsForm.name}
              onChangeText={(value) => setPatientDetailsForm((prev) => ({ ...prev, name: value }))}
              editable={isEditingPatientDetails}
            />
            <LabeledInput
              label="Telefone"
              value={patientDetailsForm.phone}
              onChangeText={(value) => setPatientDetailsForm((prev) => ({ ...prev, phone: value }))}
              editable={isEditingPatientDetails}
            />
            <PickerField
              label="Data de nascimento"
              value={formatDateBr(patientDetailsForm.birthDate)}
              placeholder="dd/mm/aaaa"
              onPress={() => {
                if (isEditingPatientDetails) {
                  openPicker('patientDetailsBirthDate');
                }
              }}
              disabled={!isEditingPatientDetails}
            />
            <LabeledInput
              label="CPF"
              value={patientDetailsForm.cpf}
              onChangeText={(value) => setPatientDetailsForm((prev) => ({ ...prev, cpf: value }))}
              editable={isEditingPatientDetails}
            />
            <LabeledInput
              label="RG"
              value={patientDetailsForm.rg}
              onChangeText={(value) => setPatientDetailsForm((prev) => ({ ...prev, rg: value }))}
              editable={isEditingPatientDetails}
            />

            <Text style={styles.label}>Sexo</Text>
            <View style={styles.segmentRow}>
              {(['masculino', 'feminino', 'outro'] as Sex[]).map((sex) => (
                <Chip
                  key={sex}
                  label={sex}
                  selected={patientDetailsForm.sex === sex}
                  onPress={() => {
                    if (isEditingPatientDetails) {
                      setPatientDetailsForm((prev) => ({ ...prev, sex }));
                    }
                  }}
                />
              ))}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                style={[styles.secondaryButton, styles.modalActionSecondary]}
                onPress={() => {
                  if (isEditingPatientDetails) {
                    const current = patients.find((p) => p.id === selectedPatientId);
                    if (current) {
                      setPatientDetailsForm({
                        name: current.name,
                        phone: current.phone || '',
                        birthDate: current.birthDate || '',
                        cpf: current.cpf || '',
                        rg: current.rg || '',
                        sex: current.sex || 'outro',
                      });
                    }
                    setIsEditingPatientDetails(false);
                    return;
                  }
                  setShowPatientDetailsModal(false);
                }}
              >
                <Text style={styles.secondaryButtonText}>{isEditingPatientDetails ? 'Cancelar' : 'Fechar'}</Text>
              </Pressable>

              {!isEditingPatientDetails ? (
                <ActionButton
                  label="Editar"
                  style={styles.modalActionPrimary}
                  onPress={() => setIsEditingPatientDetails(true)}
                />
              ) : (
                <ActionButton
                  label="Salvar"
                  style={styles.modalActionPrimary}
                  onPress={savePatientDetails}
                />
              )}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showAppointmentModal}
        animationType="fade"
        transparent
        onRequestClose={() => setShowAppointmentModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Novo agendamento</Text>

            <LabeledInput
              label="Pesquisar paciente"
              value={appointmentPatientSearch}
              onChangeText={setAppointmentPatientSearch}
            />
            <View style={styles.inputBlock}>
              <Text style={styles.label}>Paciente</Text>
              <View style={styles.searchResultsBox}>
                {appointmentPatientSearch.trim().length === 0 && (
                  <Text style={styles.selectPlaceholder}>Digite nome, CPF ou RG para buscar pacientes.</Text>
                )}
                {appointmentPatientSearch.trim().length > 0 && filteredAppointmentPatients.length === 0 && (
                  <Text style={styles.selectPlaceholder}>Nenhum paciente encontrado para essa busca.</Text>
                )}
                {filteredAppointmentPatients.length > 0 && (
                  <FlatList
                    data={filteredAppointmentPatients}
                    keyExtractor={(item) => String(item.id)}
                    style={styles.searchResultsScroll}
                    contentContainerStyle={styles.searchResultsContent}
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    renderItem={({ item: patient }) => {
                      const isSelected = appointmentForm.patientId === String(patient.id);
                      return (
                        <Pressable
                          style={[styles.patientOption, isSelected && styles.patientOptionActive]}
                          onPress={() => setAppointmentForm((prev) => ({ ...prev, patientId: String(patient.id) }))}
                        >
                          <View style={styles.patientOptionColumn}>
                            <Text style={styles.patientOptionName}>{patient.name}</Text>
                            <Text style={styles.patientOptionMeta}>Nascimento: {formatDateBr(patient.birthDate) || '-'}</Text>
                          </View>
                          <View style={[styles.patientOptionColumn, styles.patientOptionColumnRight]}>
                            <Text style={styles.patientOptionMeta}>CPF: {patient.cpf || '-'}</Text>
                            <Text style={styles.patientOptionMeta}>RG: {patient.rg || '-'}</Text>
                          </View>
                        </Pressable>
                      );
                    }}
                  />
                )}
              </View>
            </View>
            <PickerField
              label="Data"
              value={formatDateBr(appointmentForm.appointmentDate)}
              placeholder="dd/mm/aaaa"
              onPress={() => openPicker('appointmentDate')}
            />
            <PickerField
              label="Hora"
              value={formatTimeBr(appointmentForm.appointmentTime)}
              placeholder="hh:mm"
              onPress={() => openPicker('appointmentTime')}
            />

            <Pressable style={styles.secondaryButton} onPress={setAppointmentNow}>
              <Text style={styles.secondaryButtonText}>Agora</Text>
            </Pressable>

            <LabeledInput
              label="Observações"
              value={appointmentForm.notes}
              onChangeText={(value) => setAppointmentForm((prev) => ({ ...prev, notes: value }))}
            />

            <View style={styles.modalActions}>
              <Pressable
                style={[styles.secondaryButton, styles.modalActionSecondary]}
                onPress={() => {
                  setAppointmentPatientSearch('');
                  setAppointmentPatientResults([]);
                  setShowAppointmentModal(false);
                }}
              >
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
              <ActionButton
                label="Salvar"
                style={styles.modalActionPrimary}
                onPress={async () => {
                  const saved = await createAppointment();
                  if (saved) {
                    setAppointmentPatientSearch('');
                    setAppointmentPatientResults([]);
                    setShowAppointmentModal(false);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#0f766e" />
        </View>
      )}

      {pickerVisible && (
        <DateTimePicker
          value={pickerValue}
          mode={pickerMode}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          is24Hour
          onChange={handlePickerChange}
        />
      )}
    </View>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.tabButton, active && styles.tabButtonActive]} onPress={onPress}>
      <Text style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  onPress,
  style,
}: {
  label: string;
  onPress: () => void;
  style?: object;
}) {
  return (
    <Pressable style={[styles.actionButton, style]} onPress={onPress}>
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.chip, selected && styles.chipSelected]} onPress={onPress}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function LabeledInput({
  label,
  value,
  onChangeText,
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  editable?: boolean;
}) {
  return (
    <View style={styles.inputBlock}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, !editable && styles.inputReadOnly]}
        value={value}
        onChangeText={onChangeText}
        editable={editable}
      />
    </View>
  );
}

function SimpleSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.inputBlock}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.selectList}>
        {options.length === 0 && <Text style={styles.selectPlaceholder}>Digite nome ou CPF para buscar pacientes.</Text>}
        {options.map((option) => (
          <Pressable
            key={option.value}
            style={[styles.selectOption, option.value === value && styles.selectOptionActive]}
            onPress={() => onChange(option.value)}
          >
            <Text style={[styles.selectOptionText, option.value === value && styles.selectOptionTextActive]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function PickerField({
  label,
  value,
  placeholder,
  onPress,
  disabled = false,
}: {
  label: string;
  value: string;
  placeholder: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.inputBlock}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={[styles.input, disabled && styles.inputReadOnly]} onPress={onPress} disabled={disabled}>
        <Text style={value ? styles.inputText : styles.inputPlaceholder}>{value || placeholder}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  pageContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 1200,
    alignSelf: 'center',
  },
  header: {
    paddingTop: 54,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0f172a',
  },
  subtitle: {
    marginTop: 4,
    color: '#475569',
  },
  navBar: {
    backgroundColor: '#0f766e',
    borderBottomWidth: 1,
    borderBottomColor: '#0d5f59',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 6,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  tabButtonActive: {
    backgroundColor: '#ffffff',
  },
  tabButtonText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 12,
  },
  tabButtonTextActive: {
    color: '#0f766e',
  },
  content: {
    padding: 12,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  secondaryButton: {
    backgroundColor: '#e2e8f0',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    color: '#1e293b',
    fontWeight: '700',
    fontSize: 12,
  },
  inputBlock: {
    gap: 5,
  },
  label: {
    color: '#334155',
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
  },
  inputReadOnly: {
    backgroundColor: '#f8fafc',
  },
  inputText: {
    color: '#0f172a',
  },
  inputPlaceholder: {
    color: '#94a3b8',
  },
  selectList: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 8,
    gap: 8,
  },
  selectPlaceholder: {
    color: '#64748b',
  },
  searchResultsBox: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 8,
    minHeight: 72,
  },
  searchResultsScroll: {
    maxHeight: 220,
  },
  searchResultsContent: {
    gap: 8,
  },
  selectOption: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
  },
  selectOptionActive: {
    backgroundColor: '#134e4a',
  },
  selectOptionText: {
    color: '#0f172a',
  },
  selectOptionTextActive: {
    color: '#ffffff',
  },
  patientOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
  },
  patientOptionActive: {
    backgroundColor: '#dbeafe',
    borderWidth: 1,
    borderColor: '#60a5fa',
  },
  patientOptionColumn: {
    flex: 1,
    gap: 2,
  },
  patientOptionColumnRight: {
    alignItems: 'flex-end',
  },
  patientOptionName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  patientOptionMeta: {
    fontSize: 11,
    color: '#475569',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#e2e8f0',
  },
  chipSelected: {
    backgroundColor: '#0f766e',
  },
  chipText: {
    color: '#334155',
    fontWeight: '600',
  },
  chipTextSelected: {
    color: '#ffffff',
  },
  actionButton: {
    marginTop: 4,
    backgroundColor: '#0f766e',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  modalActionSecondary: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  modalActionPrimary: {
    flex: 1,
    marginTop: 0,
    minHeight: 44,
    justifyContent: 'center',
  },
  sectionTitle: {
    marginTop: 8,
    color: '#0f172a',
    fontWeight: '700',
    fontSize: 16,
  },
  itemRow: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    gap: 4,
    backgroundColor: '#ffffff',
  },
  itemTitle: {
    color: '#0f172a',
    fontWeight: '700',
  },
  itemMeta: {
    color: '#475569',
  },
  smallButton: {
    marginTop: 6,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  smallButtonText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  metricBox: {
    borderRadius: 12,
    backgroundColor: '#ecfeff',
    borderWidth: 1,
    borderColor: '#a5f3fc',
    padding: 14,
    gap: 4,
  },
  metricLabel: {
    color: '#0e7490',
    fontWeight: '600',
  },
  metricValue: {
    color: '#155e75',
    fontWeight: '800',
    fontSize: 28,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
});
