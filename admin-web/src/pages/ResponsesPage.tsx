/**
 * /responses - submitted checklists and questionnaires; turn low scores into tasks.
 */
import React, { useEffect, useMemo, useState } from "react";
import { FileCheck2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import EmptyState from "../components/common/EmptyState";
import Input from "../components/common/Input";
import Select from "../components/common/Select";
import Table from "../components/common/Table";
import ChecklistQuestions, { goToQuestion } from "../components/common/ChecklistQuestions";
import { AuditAnswers, answersForRun, scoreAnswers, unansweredQuestions } from "../components/fives/auditAnswers";
import { assessmentService } from "../services/assessment.service";
import { operationsService } from "../services/operations.service";
import {
  AssessmentResponse,
  AssessmentTemplate,
} from "../types/assessment.types";
import { useSaveFailure } from '../hooks/useSaveFailure';
import { useAuth } from '../contexts/AuthContext';
import { useOneSend } from "../hooks/useOneSend";
import { useUnsavedWarning } from "../hooks/useUnsavedWarning";
import { daysFromToday, stampDayTime } from '../utils/localDay';
import { saidByNotice } from "../utils/saidByNotice";

const statusClasses = {
  in_progress:
    "bg-yellow-50 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  submitted:
    "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  reviewed: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  rejected: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

const ResponsesPage: React.FC = () => {
  const { t } = useTranslation();
  const saveFailed = useSaveFailure();
  const { user, hasPermission } = useAuth();
  const mayAnswer = hasPermission("audits:create");
  const mayReview = hasPermission("audits:update");
  const mayRaiseWork = hasPermission("tasks:create");
  const [responses, setResponses] = useState<AssessmentResponse[]>([]);
  const [templates, setTemplates] = useState<AssessmentTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [answers, setAnswers] = useState<AuditAnswers>({});
  // Set by sending too early, and cleared by a different questionnaire.
  const [missing, setMissing] = useState<string[]>([]);
  const [department, setDepartment] = useState("");
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      assessmentService.getResponses(),
      assessmentService.getTemplates(),
    ])
      .then(([responseItems, templateItems]) => {
        setResponses(responseItems);
        setTemplates(templateItems);
        setSelectedTemplateId(
          templateItems.find((template) => template.status === "published")
            ?.id ||
            templateItems[0]?.id ||
            "",
        );
      })
      .catch(saidByNotice)
      .finally(() => setLoading(false));
  }, []);

  const templateById = useMemo(
    () =>
      Object.fromEntries(templates.map((template) => [template.id, template])),
    [templates],
  );

  const selectedTemplate = templates.find(
    (template) => template.id === selectedTemplateId,
  );
  const filteredResponses = useMemo(
    () =>
      filter === "all"
        ? responses
        : responses.filter(
            (response) =>
              response.status === filter || response.department === filter,
          ),
    [filter, responses],
  );

  const departments = Array.from(
    new Set(responses.map((response) => response.department).filter(Boolean)),
  );
  const averageScore = responses.length
    ? Math.round(
        responses.reduce((sum, response) => sum + response.score, 0) /
          responses.length,
      )
    : 0;

  // Written answers alone measure nothing: there is no score to show for them.
  const isMeasured = Boolean(selectedTemplate?.questions.some((question) => question.type !== "text"));
  const draftScore = isMeasured ? scoreAnswers(selectedTemplate, answers) : 100;
  const left = unansweredQuestions(selectedTemplate, answers).filter((question) => missing.includes(question.id)).length;

  const { sending, sendOnce } = useOneSend();
  // A half-answered questionnaire is not thrown away by a reload without asking.
  useUnsavedWarning(Object.keys(answers).length > 0);

  const submitResponse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedTemplate) return;

    const unanswered = unansweredQuestions(selectedTemplate, answers).map((question) => question.id);
    setMissing(unanswered);
    if (unanswered.length) {
      goToQuestion(unanswered[0]);
      return;
    }

    let response: AssessmentResponse;
    try {
      response = await assessmentService.createResponse({
        templateId: selectedTemplate.id,
        respondent: user?.name || t("responses.anonymousRespondent"),
        department: department.trim() || selectedTemplate.industry || t("responses.noDepartment"),
        status: "submitted",
        score: draftScore,
        submittedAt: new Date().toISOString(),
        answers: answersForRun(selectedTemplate, answers),
      });
    } catch (error) {
      saveFailed(error);
      return;
    }

    setResponses((current) => [response, ...current]);
    setAnswers({});
    setMessage(t("responses.submittedWithScore", { score: response.score }));
  };

  const reviewResponse = async (
    response: AssessmentResponse,
    status: AssessmentResponse["status"],
  ) => {
    try {
      const updated = await assessmentService.reviewResponse(response.id, status);
      setResponses((current) =>
        current.map((item) => (item.id === response.id ? updated : item)),
      );
    } catch (error) {
      saveFailed(error);
    }
  };

  const createActionTask = async (response: AssessmentResponse) => {
    const template = templateById[response.templateId];
    try {
      await operationsService.createTask({
      // Written in the language of whoever raises it, like a typed task.
      title: t("responses.improveTitle", { template: template?.title || t("responses.assessment") }),
      description: t("responses.improveDescription", { respondent: response.respondent, score: response.score }),
      status: "todo",
      priority: response.score < 75 ? "high" : "medium",
      dueDate: daysFromToday(5),
      estimatedHours: 2,
      actualHours: 0,
      });
    } catch (error) {
      saveFailed(error);
      return;
    }
    setMessage(t("responses.improvementTaskCreated"));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <h1 className="page-title">
            {t("responses.title")}
          </h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {t("responses.subtitle")}
          </p>
        </div>
        <Select
          className="sm:w-56"
          aria-label={t("responses.filterResponses")}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">{t("responses.allResponses")}</option>
          <option value="submitted">{t("responses.submitted")}</option>
          <option value="reviewed">{t("responses.reviewed")}</option>
          <option value="rejected">{t("responses.rejected")}</option>
          {departments.map((departmentName) => (
            <option key={departmentName} value={departmentName}>
              {departmentName}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t("responses.responses")}</div>
          <div className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white">
            {responses.length}
          </div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t("responses.submitted")}</div>
          <div className="mt-2 text-2xl font-semibold text-green-700">
            {
              responses.filter((response) => response.status === "submitted")
                .length
            }
          </div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t("responses.reviewed")}</div>
          <div className="mt-2 text-2xl font-semibold text-blue-600">
            {
              responses.filter((response) => response.status === "reviewed")
                .length
            }
          </div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t("responses.averageScore")}</div>
          <div className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white">
            {averageScore}%
          </div>
        </Card>
      </div>

      {message && (
        <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-300">
          {message}
        </div>
      )}

      <div className={`grid gap-6 ${mayAnswer ? "xl:grid-cols-[420px_1fr]" : ""}`}>
        {mayAnswer && (
        <Card
          title={t("responses.submitResponse")}
          subtitle={selectedTemplate?.description || t("responses.chooseTemplate")}
        >
          <form onSubmit={(event) => void sendOnce(() => submitResponse(event))} className="space-y-4">
            <Select
              label={t("responses.template")}
              value={selectedTemplateId}
              onChange={(event) => {
                setSelectedTemplateId(event.target.value);
                setAnswers({});
                setMissing([]);
              }}
            >
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.title}
                </option>
              ))}
            </Select>

            <div className="grid gap-3 md:grid-cols-2">
              {/* The server signs the answers with this account, so it is said here and not asked. */}
              <div>
                <div className="text-sm font-medium text-gray-700 dark:text-gray-300">{t("responses.respondent")}</div>
                <div className="mt-3 text-sm text-gray-900 dark:text-white">{user?.name}</div>
              </div>
              <Input
                label={t("responses.department")}
                placeholder={t("responses.department")}
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
              />
            </div>

            {isMeasured && (
              <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950/30">
                <div className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  {t("responses.currentScore")}
                </div>
                <div className="mt-1 text-2xl font-semibold text-blue-700 dark:text-blue-300">
                  {draftScore}%
                </div>
              </div>
            )}

            <ChecklistQuestions
              questions={selectedTemplate?.questions ?? []}
              answers={answers}
              onAnswer={(questionId, value) => setAnswers((current) => ({ ...current, [questionId]: value }))}
              missing={missing}
            />

            {left > 0 && (
              <p role="alert" className="text-sm font-medium text-amber-800 dark:text-amber-300">
                {t("zone.auditUnanswered", { count: left })}
              </p>
            )}

            <Button fullWidth disabled={!selectedTemplate || loading} type="submit" loading={sending}>
              {t("responses.submitResponse")}
            </Button>
          </form>
        </Card>
        )}

        <Card
          title={`${t("responses.queue")} (${filteredResponses.length})`}
          loading={loading}
        >
          <Table
            rows={filteredResponses}
            rowKey={(response) => response.id}
            columns={[
              {
                key: "respondent",
                header: t("responses.respondent"),
                render: (response) => (
                  <>
                    <div className="font-medium text-gray-900 dark:text-white">{response.respondent}</div>
                    <div className="text-xs text-gray-500">{stampDayTime(response.submittedAt)}</div>
                  </>
                ),
              },
              {
                key: "template",
                header: t("responses.template"),
                render: (response) => templateById[response.templateId]?.title || t("responses.unknownTemplate"),
              },
              { key: "department", header: t("responses.department") },
              {
                key: "score",
                header: t("responses.score"),
                render: (response) => (
                  <span
                    className={
                      response.score < 80 ? "font-semibold text-yellow-700" : "font-semibold text-green-700"
                    }
                  >
                    {response.score}%
                  </span>
                ),
              },
              {
                key: "status",
                header: t("responses.status"),
                render: (response) => (
                  <span className={`rounded-full px-2 py-1 text-xs font-medium ${statusClasses[response.status]}`}>
                    {t(`actions.status.${response.status}`, { defaultValue: response.status })}
                  </span>
                ),
              },
              {
                key: "actions",
                header: t("responses.actions"),
                render: (response) => (
                  <div className="flex flex-wrap gap-2">
                    {mayReview && response.status !== "reviewed" && (
                      <button
                        className="text-xs font-medium text-blue-600"
                        onClick={() => reviewResponse(response, "reviewed")}
                        type="button"
                      >
                        {t("responses.markReviewed")}
                      </button>
                    )}
                    {mayRaiseWork && response.score < 85 && (
                      <button
                        className="text-xs font-medium text-green-700"
                        onClick={() => createActionTask(response)}
                        type="button"
                      >
                        {t("responses.createTask")}
                      </button>
                    )}
                    {mayReview && response.status !== "rejected" && (
                      <button
                        className="text-xs font-medium text-red-700"
                        onClick={() => reviewResponse(response, "rejected")}
                        type="button"
                      >
                        {t("responses.reject")}
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            empty={
              <EmptyState
                icon={FileCheck2}
                title={responses.length ? t("responses.noMatchTitle") : t("responses.emptyTitle")}
                description={
                  responses.length
                    ? t("responses.noMatchDescription")
                    : t("responses.emptyDescription")
                }
              />
            }
          />
        </Card>
      </div>
    </div>
  );
};

export default ResponsesPage;
