import { Avatar, useEdificeClient } from '@open-ent/react';
import { Editor } from '@open-ent/react/editor';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { api, Message, Subject } from '../api';
import { setLanguage } from '../locale';
import { formatDateTime, ownerName, sortMessages } from '../utils';

/** Délai laissé à l'éditeur pour rendre les contenus (formules, médias) avant de guetter les images. */
const RENDER_DELAY_MS = 2000;
const POLL_MS = 200;

/**
 * Page d'impression, hors du bandeau ENT : toute une catégorie (`#/print/:catId`) ou un seul sujet
 * (`#/print/:catId/subject/:subId`), chaque sujet suivi de ses messages du plus ancien au plus récent.
 * Ouverte dans un nouvel onglet à l'adresse historique `/forum/print/forum#/print/…`, elle lance
 * l'impression du navigateur une fois toutes les images chargées (ou en échec), comme l'ancienne page.
 */
export function Print() {
  const { catId = '', subId } = useParams();
  const { t } = useTranslation(['forum', 'common']);
  const { init, currentLanguage } = useEdificeClient();
  setLanguage(currentLanguage);

  const query = useQuery({
    queryKey: ['forum', 'print', catId, subId ?? ''],
    enabled: !!catId,
    queryFn: async () => {
      const [category, subjects] = await Promise.all([api.getCategory(catId), api.getSubjects(catId)]);
      const selected = subId ? subjects.filter((s) => s._id === subId) : subjects;
      const threads: Array<{ subject: Subject; messages: Message[] }> = await Promise.all(
        selected.map(async (subject) => ({
          subject,
          messages: sortMessages(await api.getMessages(catId, subject._id)),
        })),
      );
      return { category, threads };
    },
  });

  // Impression unique, une fois le contenu rendu et toutes les images chargées ou en échec.
  const printed = useRef(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!init || !query.data || printed.current) return;
    let poll: ReturnType<typeof setInterval> | undefined;
    const delay = setTimeout(() => {
      poll = setInterval(() => {
        const pending = Array.from(document.images).filter((img) => !img.complete);
        if (pending.length > 0 || printed.current) return;
        clearInterval(poll);
        printed.current = true;
        setReady(true);
        window.print();
      }, POLL_MS);
    }, RENDER_DELAY_MS);
    return () => {
      clearTimeout(delay);
      if (poll) clearInterval(poll);
    };
  }, [init, query.data]);

  if (!init || query.isLoading) {
    return <p className="container py-16">{t('forum.loading', { defaultValue: 'Chargement…' })}</p>;
  }
  if (query.isError || !query.data) {
    return (
      <div className="container py-16">
        <div className="alert alert-warning" role="alert">
          {t('forum.error', { defaultValue: 'Une erreur est survenue.' })}
        </div>
      </div>
    );
  }

  const { category, threads } = query.data;
  return (
    <div className="container py-16 forum-print" data-forum-print={ready ? 'ready' : 'pending'}>
      {threads.map(({ subject, messages }) => (
        <section key={subject._id} className="forum-print-subject mb-32">
          <h1 className="mb-16">
            {t('forum.title', { defaultValue: 'Forum' })}
            <span className="text-muted"> / {category.name} / </span>
            {subject.title}
          </h1>
          {messages.length === 0 && (
            <p className="text-muted">{t('forum.no.messages', { defaultValue: 'Aucun message dans ce sujet.' })}</p>
          )}
          <ul className="list-unstyled">
            {messages.map((msg) => (
              <li key={msg._id} className="forum-print-message d-flex gap-16 py-12 border-bottom">
                <div className="text-center flex-shrink-0" style={{ width: 120 }}>
                  {msg.owner?.userId && (
                    <Avatar
                      src={`/userbook/avatar/${msg.owner.userId}?thumbnail=100x100`}
                      alt=""
                      size="md"
                      variant="circle"
                      className="mx-auto mb-4"
                    />
                  )}
                  <div>
                    <strong>{ownerName(msg.owner)}</strong>
                  </div>
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    {formatDateTime(msg.created)}
                  </div>
                </div>
                <div className="flex-grow-1">
                  <Editor content={msg.content ?? ''} mode="read" variant="ghost" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default Print;
