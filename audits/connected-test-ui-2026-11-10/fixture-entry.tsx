import React from 'react';
import {createRoot} from 'react-dom/client';
import {ConnectedTestWorkspace} from '/workspace/brisk-prototype/src/components/test-connection/ConnectedTestScreen';
import {parseCreationContext,parseInitialSnapshot} from '/workspace/brisk-prototype/src/backend/connected-test-workflow';
import {fixtureBrief,fixtureContext,fixtureProjectId,fixtureSnapshot} from '/workspace/brisk-prototype/src/backend/connected-test-fixtures';
const raw=fixtureBrief();
let project={...parseInitialSnapshot(fixtureSnapshot(),fixtureProjectId),brief:{projectId:fixtureProjectId,projectRevision:1,brief:{revisionId:raw.brief.revision_id,revisionNumber:1,schemaVersion:1 as const,content:raw.brief.content}}};
const factory=(invalidate:()=>void)=>({
 signIn:async()=>parseCreationContext(fixtureContext),signOut:async()=>invalidate(),loadContext:async()=>parseCreationContext(fixtureContext),
 create:async()=>project,retryCreate:async()=>project,open:async()=>project,
 save:async(_p:unknown,content:typeof raw.brief.content)=>{project={...project,brief:{...project.brief,projectRevision:2,brief:{...project.brief.brief,content}}};return project.brief;},
 retrySave:async()=>project.brief,dispose:()=>{},
});
createRoot(document.getElementById('root')!).render(<ConnectedTestWorkspace createWorkflow={factory}/>);
