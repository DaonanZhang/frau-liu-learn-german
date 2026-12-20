import { Navigate, createBrowserRouter, RouterProvider, useLocation, useParams } from "react-router-dom";
import AppLayout from "./layouts/AppLayout.jsx";
import Home from "./pages/Home.jsx";
import VideoStudyPage from "./pages/VideoStudy/VideoStudyPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import RecoverPhonePage from "./pages/RecoverPhonePage.jsx";
import ActivatePage from "./pages/ActivatePage.jsx";
import ActivateEntitlementPage from "./pages/ActivateEntitlementPage.jsx";
import LexiconPage from "./pages/LexiconPage/LexiconPage.jsx";
import LearningRecordPage from "./pages/RecordPage/LearningRecordPage.jsx";
import ManualPage from "./pages/ManualPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import FavoriteQuestionsPage from "./pages/FavoriteQuestionsPage.jsx";
import ModulePage from "./pages/ModulePage.jsx";
import VlogModulePage from "./pages/VlogModulePage.jsx";
import ExamPreparationModulePage from "./pages/ExamPreparationModulePage.jsx";
import ExamPreparationTipsPage from "./pages/ExamPreparationTipsPage.jsx";
import ExamPreparationGuideDetailPage from "./pages/ExamPreparationGuideDetailPage.jsx";
import ExamPreparationListeningPage from "./pages/ExamPreparationListeningPage.jsx";
import ExamPreparationSpeakingPage from "./pages/ExamPreparationSpeakingPage.jsx";
import ExamPreparationSprachbausteinePage from "./pages/ExamPreparationSprachbausteinePage.jsx";
import ExamPreparationReadingPage from "./pages/ExamPreparationReadingPage.jsx";
import ExamPreparationVocabularyPage from "./pages/ExamPreparationVocabularyPage.jsx";
import {
  LISTENING_TYPES,
  READING_TYPES,
  examPreparationTypeDescription,
  SPEAKING_TYPES,
  SPRACHBAUSTEINE_TYPES,
} from "./pages/examPreparationTypeContent.js";
import ClozeChoicePage from "./pages/ClozeChoicePage.jsx";
import ClozeMatchingPage from "./pages/ClozeMatchingPage.jsx";
import ExamPreparationWritingPage from "./pages/ExamPreparationWritingPage.jsx";
import ExamPreparationWritingDetailPage from "./pages/ExamPreparationWritingDetailPage.jsx";
import MockExamPage from "./pages/mockExam/MockExamPage.jsx";
import MockExamRecordsPage from "./pages/MockExamRecordsPage.jsx";
import ExerciseSelectionPage from "./pages/ExerciseSelectionPage.jsx";
import ListeningExercisePage from "./pages/ListeningExercisePage.jsx";
import ReadingTitleMatchingPage from "./pages/ReadingTitleMatchingPage.jsx";
import ReadingUnderstandingPage from "./pages/ReadingUnderstandingPage.jsx";
import ReadingAdMatchingPage from "./pages/ReadingAdMatchingPage.jsx";
import SpeakingTeilExercisePage from "./pages/SpeakingTeilExercisePage.jsx";
import ModulePurchasePage from "./pages/ModulePurchasePage.jsx";
import ModuleCheckoutPage from "./pages/ModuleCheckoutPage.jsx";
import AlipayReturnPage from "./pages/AlipayReturnPage.jsx";
import { fetchListeningExercises } from "./api/exam_preparation/listeningExercises.js";
import {
  fetchReadingAdMatchingExercises,
} from "./api/exam_preparation/readingAdMatching.js";
import {
  fetchReadingTitleMatchingExercises,
} from "./api/exam_preparation/readingTitleMatching.js";
import {
  fetchReadingUnderstandingExercises,
} from "./api/exam_preparation/readingUnderstanding.js";
import {
  fetchClozeChoiceExercises,
  fetchClozeMatchingExercises,
} from "./api/exam_preparation/clozeExercises.js";
import { fetchSpeakingTeilExercises } from "./api/exam_preparation/speakingExercises.js";

import { AuthProvider } from "./api/auth";
import { useAuth } from "./api/auth/useAuth.js";
import ModuleAccessGate from "./components/ModuleAccessGate.jsx";
import { examPreparationLevelPath, examPreparationScope } from "./utils/examPreparationScope.js";

export function examPreparationLevelHomeRoutes() {
  return [
    { path: "/modules/exam-preparation", element: <ExamPreparationModulePage /> },
    { path: "/modules/exam-preparation/b1", element: <ExamPreparationModulePage level="b1" /> },
    { path: "/modules/exam-preparation/b2", element: <ExamPreparationModulePage level="b2" /> },
    { path: "/modules/exam-preparation/c1", element: <ExamPreparationModulePage level="c1" /> },
    { path: "/modules/exam-preparation/goethe/b1", element: <ExamPreparationModulePage level="b1" examType="goethe" /> },
    { path: "/modules/exam-preparation/c1/wortschatz", element: <ExamPreparationVocabularyPage /> },
  ];
}

function ExamPreparationLevelGate({ children }) {
  const { examType, level } = useParams();
  if (!examPreparationScope(level, examType)) return <Navigate to="/modules/exam-preparation" replace />;
  return children;
}

function FallbackRedirect() {
  const { loading, isAuthenticated } = useAuth();

  if (loading) {
    return null;
  }

  return <Navigate to={isAuthenticated ? "/" : "/login"} replace />;
}

function LegacyExamPreparationRedirect({ to }) {
  const location = useLocation();
  const params = useParams();
  const target = to.replace(/:([A-Za-z0-9_]+)/g, (_, key) => params[key] || "");
  return <Navigate to={`${target}${location.search}${location.hash}`} replace />;
}

function InvalidExamPreparationRoute() {
  return <Navigate to="/modules/exam-preparation" replace />;
}

function SpeakingTeilSelectionPage({ teil }) {
  return (
    <ExerciseSelectionPage
      backTo={(scope) => scope.examType === "GOETHE"
        ? examPreparationLevelPath(scope)
        : `${examPreparationLevelPath(scope)}/sprechen`}
      backLabel="← Zurück zu Sprechen"
      eyebrow="Sprechen"
      title={(scope) => scope.level === "C1" ? ["Teil 1A", "Teil 1a + Teil 1b", "Teil 2"][teil - 1] : `Teil ${teil}`}
      description={(scope) => scope.examType === "GOETHE" && teil === 2
        ? "Präsentiere ein Thema Schritt für Schritt anhand von fünf Folien."
        : examPreparationTypeDescription(
          scope.examType === "GOETHE" && teil === 1 ? SPEAKING_TYPES[2] : SPEAKING_TYPES[teil - 1],
          scope.level,
        )}
      fetchExercises={(scope) => fetchSpeakingTeilExercises(teil, scope)}
      buildExerciseHref={(exercise, scope) => `${examPreparationLevelPath(scope)}/sprechen/teil-${teil}/${exercise.id}`}
      buildCardTitle={teil === 1
        ? (exercise, index, scope) => scope.examType === "GOETHE"
          ? exercise?.exercise_base?.title?.trim() || `Übung ${index + 1}`
          : `${exercise?.exercise_base?.title?.trim() || "Einander kennenlernen"} Beispiel ${index + 1}`
        : undefined}
      cardDescription="Öffne diese Aufgabe und sprich sie anhand der angegebenen Stichpunkte durch."
    />
  );
}

export function addExamPreparationLevelRoutes(routes) {
  return routes.flatMap((route) => {
    const prefix = "/modules/exam-preparation";
    if ([`${prefix}/b1`, `${prefix}/b2`, `${prefix}/c1`, `${prefix}/goethe/b1`, `${prefix}/*`].includes(route.path)) {
      return [route];
    }
    if (!route.path?.startsWith(`${prefix}/`)) return [route];
    if (route.path.includes(":examType")) {
      return [{ ...route, element: <ExamPreparationLevelGate>{route.element}</ExamPreparationLevelGate> }];
    }
    const suffix = route.path.slice(prefix.length);
    const canonicalPath = `${prefix}/:level${suffix}`;
    return [
      { ...route, path: canonicalPath, element: <ExamPreparationLevelGate>{route.element}</ExamPreparationLevelGate> },
      { path: route.path, element: <LegacyExamPreparationRedirect to={canonicalPath.replace(":level", "b1")} /> },
    ];
  });
}

function protectExamPreparationRoutes(routes) {
  return routes.map((route) => {
    const path = String(route.path || "");
    if (!path.startsWith("/modules/exam-preparation") && path !== "/favorite-questions") {
      return route;
    }
    return {
      ...route,
      element: (
        <ModuleAccessGate moduleId="exam-preparation">
          {route.element}
        </ModuleAccessGate>
      ),
    };
  });
}

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/recover-phone", element: <RecoverPhonePage /> },
  { path: "/activate", element: <ActivatePage /> },
  { path: "/activate-entitlement", element: <Navigate to="/redeem-code" replace /> },
  { path: "/payments/alipay/return", element: <AlipayReturnPage /> },
  {
    element: <AppLayout />,
    children: protectExamPreparationRoutes(addExamPreparationLevelRoutes([
      { path: "/", element: <Home /> },
      { path: "/modules/science-season", element: <ModulePage /> },
      { path: "/modules/vlog-season", element: <VlogModulePage /> },
      ...examPreparationLevelHomeRoutes(),
      { path: "/modules/exam-preparation/tips", element: <ExamPreparationTipsPage /> },
      { path: "/modules/exam-preparation/tips/:guideId", element: <ExamPreparationGuideDetailPage /> },
      { path: "/modules/exam-preparation/:examType/:level/tips", element: <ExamPreparationTipsPage /> },
      { path: "/modules/exam-preparation/:examType/:level/tips/:guideId", element: <ExamPreparationGuideDetailPage /> },
      { path: "/modules/exam-preparation/:examType/:level/mock-exam", element: <MockExamPage /> },
      { path: "/modules/exam-preparation/:examType/:level/mock-exams", element: <MockExamRecordsPage /> },
      { path: "/modules/exam-preparation/:examType/:level/schreiben", element: <ExamPreparationWritingPage /> },
      { path: "/modules/exam-preparation/:examType/:level/schreiben/teil/:writingPart", element: <ExamPreparationWritingPage /> },
      { path: "/modules/exam-preparation/:examType/:level/schreiben/:exerciseId", element: <ExamPreparationWritingDetailPage /> },
      { path: "/modules/exam-preparation/:examType/:level/sprechen/teil-1", element: <SpeakingTeilSelectionPage teil={1} /> },
      { path: "/modules/exam-preparation/:examType/:level/sprechen/teil-1/:exerciseId", element: <SpeakingTeilExercisePage teil={1} /> },
      { path: "/modules/exam-preparation/:examType/:level/sprechen/teil-2", element: <SpeakingTeilSelectionPage teil={2} /> },
      { path: "/modules/exam-preparation/:examType/:level/sprechen/teil-2/:exerciseId", element: <SpeakingTeilExercisePage teil={2} /> },
      { path: "/modules/exam-preparation/:examType/:level/lesen", element: <ExamPreparationReadingPage /> },
      { path: "/modules/exam-preparation/:examType/:level/sprechen", element: <ExamPreparationSpeakingPage /> },
      { path: "/modules/exam-preparation/:examType/:level/sprachbausteine", element: <ExamPreparationSprachbausteinePage /> },
      {
        path: "/modules/exam-preparation/:examType/:level/lesen/teil-1",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `${examPreparationLevelPath(scope)}/lesen`}
            backLabel="← Zurück zu Lesen"
            eyebrow="Lesen"
            title="Teil 1"
            description="Lies die Texte und entscheide, ob die Aussagen richtig oder falsch sind."
            fetchExercises={(scope) => fetchReadingUnderstandingExercises(
              scope,
              { externalIdPrefix: "teil1-" },
            )}
            buildExerciseHref={(exercise, scope) => `${examPreparationLevelPath(scope)}/lesen/teil-1/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und bearbeite die Aussagen zum Text."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/:examType/:level/lesen/teil-1/:exerciseId",
        element: <ReadingUnderstandingPage backPath="lesen/teil-1" />,
      },
      {
        path: "/modules/exam-preparation/:examType/:level/lesen/teil-5",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => examPreparationLevelPath(scope)}
            backLabel="← Zurück zu Goethe B1"
            eyebrow="Lesen"
            title="Teil 5"
            description="Lies den Text und wähle für jede Aufgabe die passende Antwort."
            fetchExercises={(scope) => fetchReadingUnderstandingExercises(
              scope,
              { externalIdPrefix: "teil5-" },
            )}
            buildExerciseHref={(exercise, scope) => `${examPreparationLevelPath(scope)}/lesen/teil-5/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und beantworte die vier Fragen zum Text."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/:examType/:level/lesen/teil-5/:exerciseId",
        element: <ReadingUnderstandingPage backPath="lesen/teil-5" />,
      },
      {
        path: "/modules/exam-preparation/:examType/:level/sprachbausteine/cloze-choice",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `${examPreparationLevelPath(scope)}/sprachbausteine`}
            backLabel="← Zurück zu Sprachbausteine"
            eyebrow="Sprachbausteine"
            title="Teil 1"
            description={SPRACHBAUSTEINE_TYPES[0].description}
            fetchExercises={fetchClozeChoiceExercises}
            buildExerciseHref={(exercise, scope) => `${examPreparationLevelPath(scope)}/sprachbausteine/cloze-choice/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und bearbeite die Lücken mit den vorgegebenen Optionen."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/:examType/:level/sprachbausteine/cloze-choice/:exerciseId",
        element: <ClozeChoicePage />,
      },
      {
        path: "/modules/exam-preparation/:examType/:level/sprachbausteine/cloze-matching",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `${examPreparationLevelPath(scope)}/sprachbausteine`}
            backLabel="← Zurück zu Sprachbausteine"
            eyebrow="Sprachbausteine"
            title="Teil 2"
            description={SPRACHBAUSTEINE_TYPES[1].description}
            fetchExercises={fetchClozeMatchingExercises}
            buildExerciseHref={(exercise, scope) => `${examPreparationLevelPath(scope)}/sprachbausteine/cloze-matching/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und ordne die Ausdrücke den passenden Lücken zu."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/:examType/:level/sprachbausteine/cloze-matching/:exerciseId",
        element: <ClozeMatchingPage />,
      },
      { path: "/modules/exam-preparation/hoeren", element: <ExamPreparationListeningPage /> },
      { path: "/modules/exam-preparation/sprechen", element: <ExamPreparationSpeakingPage /> },
      { path: "/modules/exam-preparation/sprachbausteine", element: <ExamPreparationSprachbausteinePage /> },
      { path: "/modules/exam-preparation/schreiben", element: <ExamPreparationWritingPage /> },
      { path: "/modules/exam-preparation/schreiben/:exerciseId", element: <ExamPreparationWritingDetailPage /> },
      {
        path: "/modules/exam-preparation/sprachbausteine/cloze-choice",
        element: (
          <ExerciseSelectionPage
            backTo={(_scope) => _scope.level === "C1"
              ? `/modules/exam-preparation/${_scope.levelPath}`
              : `/modules/exam-preparation/${_scope.levelPath}/sprachbausteine`}
            backLabel="← Zurück zu Sprachbausteine"
            eyebrow="Sprachbausteine"
            title={(_scope) => _scope.level === "C1" ? "Sprachbausteine" : "Teil 1"}
            description={SPRACHBAUSTEINE_TYPES[0].description}
            fetchExercises={fetchClozeChoiceExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/sprachbausteine/cloze-choice/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und bearbeite die Lücken Schritt für Schritt mit den vorgegebenen Optionen."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/sprachbausteine/cloze-choice/:exerciseId",
        element: <ClozeChoicePage />,
      },
      {
        path: "/modules/exam-preparation/sprachbausteine/cloze-matching",
        element: (
          <ExerciseSelectionPage
            backTo={(_scope) => `/modules/exam-preparation/${_scope.levelPath}/sprachbausteine`}
            backLabel="← Zurück zu Sprachbausteine"
            eyebrow="Sprachbausteine"
            title="Teil 2"
            description={SPRACHBAUSTEINE_TYPES[1].description}
            fetchExercises={fetchClozeMatchingExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/sprachbausteine/cloze-matching/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und ordne die verfügbaren Ausdrücke den passenden Lücken zu."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/sprachbausteine/cloze-matching/:exerciseId",
        element: <ClozeMatchingPage />,
      },
      {
        path: "/modules/exam-preparation/hoeren/short-text-prep",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren`}
            backLabel="← Zurück zu Hören"
            eyebrow="Hören"
            title="Teil 1"
            description={(scope) => examPreparationTypeDescription(LISTENING_TYPES[0], scope.level)}
            fetchExercises={(scope) => fetchListeningExercises("short_text_true_false_with_prep", scope)}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren/short-text-prep/${exercise.id}`}
            cardDescription="Öffne diese Hörübung und bearbeite die Aussagen nach einer kurzen Vorbereitungszeit."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/hoeren/short-text-prep/:exerciseId",
        element: (
          <ListeningExercisePage
            listeningType="short_text_true_false_with_prep"
            backTo={(_scope) => `/modules/exam-preparation/${_scope.levelPath}/hoeren/short-text-prep`}
          />
        ),
      },
      {
        path: "/modules/exam-preparation/hoeren/short-text-once",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren`}
            backLabel="← Zurück zu Hören"
            eyebrow="Hören"
            title="Teil 2"
            description={(scope) => examPreparationTypeDescription(LISTENING_TYPES[1], scope.level)}
            fetchExercises={(scope) => fetchListeningExercises("short_text_true_false_once", scope)}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren/short-text-once/${exercise.id}`}
            cardDescription={(scope) => scope.level === "B2"
              ? "Öffne diese Hörübung und entscheide nach einmaligem Hören des Interviews, welche Aussagen richtig oder falsch sind."
              : "Öffne diese Hörübung und entscheide nach zweimaligem Hören des Gesprächs, welche Aussagen richtig oder falsch sind."}
          />
        ),
      },
      {
        path: "/modules/exam-preparation/hoeren/short-text-once/:exerciseId",
        element: (
          <ListeningExercisePage
            listeningType="short_text_true_false_once"
            backTo={(_scope) => `/modules/exam-preparation/${_scope.levelPath}/hoeren/short-text-once`}
          />
        ),
      },
      {
        path: "/modules/exam-preparation/hoeren/dialog-twice",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren`}
            backLabel="← Zurück zu Hören"
            eyebrow="Hören"
            title="Teil 3"
            description={(scope) => examPreparationTypeDescription(LISTENING_TYPES[2], scope.level)}
            fetchExercises={(scope) => fetchListeningExercises("dialog_true_false_twice", scope)}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/hoeren/dialog-twice/${exercise.id}`}
            cardDescription="Öffne diese Hörübung und entscheide beim einmaligen Hören der kurzen Texte, welche Aussagen richtig oder falsch sind."
          />
        ),
      },
      {
        path: "/modules/exam-preparation/hoeren/dialog-twice/:exerciseId",
        element: (
          <ListeningExercisePage
            listeningType="dialog_true_false_twice"
            backTo={(_scope) => `/modules/exam-preparation/${_scope.levelPath}/hoeren/dialog-twice`}
          />
        ),
      },
      { path: "/modules/exam-preparation/lesen", element: <ExamPreparationReadingPage /> },
      {
        path: "/modules/exam-preparation/lesen/cloze-matching",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/lesen`}
            backLabel="← Zurück zu Lesen"
            eyebrow="Lesen"
            title="Teil 1"
            description="从备选词语中选择合适表达，完成短文中的空格。"
            fetchExercises={fetchClozeMatchingExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/lesen/cloze-matching/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und setze die passenden Wörter in den Text ein."
          />
        ),
      },
      { path: "/modules/exam-preparation/lesen/cloze-matching/:exerciseId", element: <ClozeMatchingPage /> },
      {
        path: "/modules/exam-preparation/lesen/title-matching",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/lesen`}
            backLabel="← Zurück zu Lesen"
            eyebrow="Lesen"
            title="Teil 1"
            description={READING_TYPES[0].description}
            fetchExercises={fetchReadingTitleMatchingExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/lesen/title-matching/${exercise.id}`}
            buildCardTitle={(exercise, index) =>
              `Übung ${exercise?.exercise_base?.external_id || exercise?.id || index + 1}`
            }
            cardDescription="Öffne diese Aufgabe und finde für jeden Text die passende Überschrift."
          />
        ),
      },
      { path: "/modules/exam-preparation/lesen/title-matching/:exerciseId", element: <ReadingTitleMatchingPage /> },
      {
        path: "/modules/exam-preparation/lesen/understanding",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/lesen`}
            backLabel="← Zurück zu Lesen"
            eyebrow="Lesen"
            title={(scope) => scope.level === "C1" ? "Teil 3" : "Teil 2"}
            description={(scope) => scope.level === "C1" ? "阅读长文并完成理解题。" : READING_TYPES[1].description}
            fetchExercises={fetchReadingUnderstandingExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/lesen/understanding/${exercise.id}`}
            cardDescription="Öffne diese Aufgabe und beantworte die Fragen zum Lesetext Schritt für Schritt."
          />
        ),
      },
      { path: "/modules/exam-preparation/lesen/understanding/:exerciseId", element: <ReadingUnderstandingPage /> },
      {
        path: "/modules/exam-preparation/lesen/ad-matching",
        element: (
          <ExerciseSelectionPage
            backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/lesen`}
            backLabel="← Zurück zu Lesen"
            eyebrow="Lesen"
            title={(scope) => scope.level === "C1" ? "Teil 2" : "Teil 3"}
            description={(scope) => scope.level === "C1"
              ? "阅读一篇由 A–E 五个段落组成的文章，为每个问题选择对应段落；同一段落可以多次选择。"
              : READING_TYPES[2].description}
            fetchExercises={fetchReadingAdMatchingExercises}
            buildExerciseHref={(exercise, scope) => `/modules/exam-preparation/${scope.levelPath}/lesen/ad-matching/${exercise.id}`}
            buildCardTitle={(exercise, index, scope) => scope.level === "C1"
              ? exercise?.exercise_base?.title
              : `Übung ${exercise?.exercise_base?.external_id || exercise?.id || index + 1}`
            }
            sortByExternalId={(scope) => scope.level === "C1"}
            cardDescription={(scope) => scope.level === "C1"
              ? "Öffne den Text und ordne jeder Aussage den passenden Abschnitt A–E zu."
              : "Öffne diese Aufgabe und ordne die Situationen den passenden Anzeigen zu."}
          />
        ),
      },
      { path: "/modules/exam-preparation/lesen/ad-matching/:exerciseId", element: <ReadingAdMatchingPage /> },
      ...[1, 2, 3].flatMap((teil) => [
        {
          path: `/modules/exam-preparation/sprechen/teil-${teil}`,
          element: <SpeakingTeilSelectionPage teil={teil} />,
        },
        { path: `/modules/exam-preparation/sprechen/teil-${teil}/:exerciseId`, element: <SpeakingTeilExercisePage teil={teil} /> },
      ]),
      { path: "/modules/:moduleId/preview", element: <ModulePurchasePage /> },
      { path: "/modules/:moduleId/purchase", element: <ModuleCheckoutPage /> },
      { path: "/modules/exam-preparation/*", element: <InvalidExamPreparationRoute /> },
      { path: "/manual", element: <ManualPage /> },
      { path: "/videos/:videoId", element: <VideoStudyPage /> },
      { path: "/lexicon", element: <LexiconPage /> },
      { path: "/favorite-questions", element: <FavoriteQuestionsPage /> },
      { path: "/learning-records", element: <LearningRecordPage /> },
      { path: "/profile", element: <ProfilePage /> },
      { path: "/redeem-code", element: <ActivateEntitlementPage /> },
    ])),
  },
  { path: "*", element: <FallbackRedirect /> },
]);

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
