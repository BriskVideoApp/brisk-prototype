// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { bearerSessionPort, createHttpTestApi } from "./http-test-api";
import { testClientId, testStudioId } from "./connected-test-workflow";
import { fixtureBrief, fixtureProjectId, fixtureRevisionId, fixtureTemplateId } from "./connected-test-fixtures";
import { TestSessionError, type TestSessionPort } from "./test-session";

const origin = "https://brisk-prototype-git-codex-unified-brisk-prototype-brisk1.vercel.app";
const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_synthetic_in_memory_only", deploymentMode: "public-synthetic-test", publicTestOrigin: origin };
const key = "synthetic-operation-0001";
const createBody = { name: "Synthetic film", templateRevisionId: fixtureRevisionId, expectedStudioRevision: 3 };
const saveBody = () => ({ content: fixtureBrief().brief.content, expectedProjectRevision: 1, expectedBriefRevisionId: fixtureRevisionId as string | null });
function request(method = "GET", value?: unknown, headers: Record<string,string> = {}, url = origin + "/api/test/projects/" + fixtureProjectId + "/brief") {
  return new Request(url, { method, headers: { authorization: "Bearer synthetic-token", "content-type": "application/json", "idempotency-key": key, ...headers }, ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
}
function harness(role = "studio_admin") {
  const side = role.startsWith("client_") ? "client" : role === "studio_freelancer" ? "freelancer" : "studio";
  let identity: string | null = "synthetic-user";
  let member = true;
  let projectAccess: unknown = { user_id: identity, studio_id: testStudioId, client_company_id: testClientId, project_id: fixtureProjectId, side };
  const unsubscribe = vi.fn();
  const operation = vi.fn(async (command: string): Promise<{ data: unknown; error: {code?:string} | null }> => ({ error: null, data:
    command === "read_brief_draft" ? fixtureBrief() : command === "save_brief_draft" ? { revision_id: fixtureRevisionId, revision_number: 2, project_revision: 2 } : {
      project_id: fixtureProjectId, project_code: "synth001", project_revision: 1, studio_revision: 4,
      brief_revision_id: fixtureRevisionId, template_id: fixtureTemplateId, template_revision_id: fixtureRevisionId,
    } }));
  const port: TestSessionPort = {
    getUser: vi.fn(async () => identity ? {id: identity} : null),
    onIdentityChange: () => unsubscribe,
    rpc: vi.fn(async (command, parameters) => command === "read_session_access" ? {error:null,data:{user_id:identity,studio_memberships: member ? [{studio_id:testStudioId,access_level:role}] : []}}
      : command === "read_project_access" ? {error:null,data: member ? projectAccess : null} : operation(command)),
  };
  const makePort = vi.fn(() => port);
  return { api: createHttpTestApi(config, makePort), port, operation, makePort, unsubscribe,
    identity(id: string | null) {identity=id;}, revoke() {member=false;}, access(value: unknown) {projectAccess=value;} };
}

describe("thin isolated HTTP boundary", () => {
  it.each(["studio_admin","studio_staff","client_owner","client_user","studio_freelancer"])("loads and saves through verified %s scope", async role => {
    const h=harness(role);
    const read=await h.api(request(),fixtureProjectId); expect(read.status).toBe(200);
    expect((await read.json()).data.brief.revisionId).toBe(fixtureRevisionId);
    const saved=await h.api(request("PUT",saveBody()),fixtureProjectId); expect(saved.status).toBe(200);
    expect(h.port.rpc).toHaveBeenCalledWith("save_brief_draft",{p_project_id:fixtureProjectId,p_content:saveBody().content,p_expected_project_revision:1,p_expected_brief_revision_id:fixtureRevisionId,p_idempotency_key:key});
    expect(h.unsubscribe).toHaveBeenCalledTimes(2);
    expect(saved.headers.get("cache-control")).toBe("private, no-store");
    expect(saved.headers.has("access-control-allow-origin")).toBe(false);
  });
  it.each(["studio_admin","studio_staff"])("creates from captured template as %s; identical retry keeps payload", async role => {
    const h=harness(role);
    for(let i=0;i<2;i++) expect((await h.api(request("POST",createBody))).status).toBe(201);
    const calls=vi.mocked(h.port.rpc).mock.calls.filter(([c])=>c==="create_project_from_template");
    expect(calls).toHaveLength(2); expect(calls[0]).toEqual(calls[1]);
    expect(calls[0][1]).toEqual({p_studio_id:testStudioId,p_client_company_id:testClientId,p_template_revision_id:fixtureRevisionId,p_name:createBody.name,p_expected_studio_revision:3,p_idempotency_key:key});
  });
  it.each(["client_owner","client_user","studio_freelancer"])("cannot create with %s authority",async role=>{
    const h=harness(role);expect((await h.api(request("POST",createBody))).status).toBe(403);expect(h.operation).not.toHaveBeenCalled();
  });
  it.each([{}, {...config,enabled:"false"},{...config,url:"https://other.supabase.co"},{...config,publishableKey:"not-a-publishable-key"}])("fails closed on configuration",async cfg=>{
    const port=vi.fn();expect((await createHttpTestApi(cfg,port)(request(),fixtureProjectId)).status).toBe(503);expect(port).not.toHaveBeenCalled();
  });
  it.each<Record<string,string>>([{origin:"https://other.example"},{"sec-fetch-site":"cross-site"}])("blocks foreign browser origin",async headers=>{
    const h=harness(); expect((await h.api(request("GET",undefined,headers),fixtureProjectId)).status).toBe(403);expect(h.makePort).not.toHaveBeenCalled();
  });
  it("requires canonical request origin and does not trust forwarded origin",async()=>{
    const h=harness();const r=await h.api(request("GET",undefined,{"x-forwarded-host":new URL(origin).host},"https://other.example/api/test/projects"),fixtureProjectId);
    expect(r.status).toBe(503);expect(h.makePort).not.toHaveBeenCalled();
  });
  it("ignores cookie identity and never accepts caller identity fields",async()=>{
    const h=harness();expect((await h.api(request("GET",undefined,{authorization:"",cookie:"session=synthetic"}),fixtureProjectId)).status).toBe(401);
    expect((await h.api(request("POST",{...createBody,userId:"admin",studioId:testStudioId}))).status).toBe(400);expect(h.makePort).not.toHaveBeenCalled();
  });
  it.each([null,{}, {user_id:"other",studio_id:testStudioId,client_company_id:testClientId,project_id:fixtureProjectId,side:"client"},
    {user_id:"synthetic-user",studio_id:"other",client_company_id:testClientId,project_id:fixtureProjectId,side:"studio"},
    {user_id:"synthetic-user",studio_id:testStudioId,client_company_id:"other",project_id:fixtureProjectId,side:"client"},
    {user_id:"synthetic-user",studio_id:testStudioId,client_company_id:testClientId,project_id:fixtureRevisionId,side:"client"}])("denies absent or mismatched authority",async access=>{
    const h=harness();h.access(access);expect((await h.api(request(),fixtureProjectId)).status).toBe(403);expect(h.operation).not.toHaveBeenCalled();
  });
  it("denies revoked membership before work",async()=>{
    const h=harness("client_owner");h.revoke();expect((await h.api(request("PUT",saveBody()),fixtureProjectId)).status).toBe(403);expect(h.operation).not.toHaveBeenCalled();
  });
  it.each(["DELETE","POST","PATCH"])("does not expose other Brief commands: %s",async method=>{
    const h=harness();expect((await h.api(request(method),fixtureProjectId)).status).toBe(405);expect(h.makePort).not.toHaveBeenCalled();
  });
  it("rejects query forwarding, bad identifiers, malformed/oversized bodies and bad keys",async()=>{
    const h=harness();
    expect((await h.api(request("GET",undefined,{},origin+"/?rpc=share_brief"),fixtureProjectId)).status).toBe(400);
    expect((await h.api(request(),"invalid")).status).toBe(400);
    expect((await h.api(request("POST",createBody,{"idempotency-key":"short"}))).status).toBe(400);
    expect((await h.api(request("POST",createBody,{"content-type":"text/plain"}))).status).toBe(415);
    expect((await h.api(request("POST",{...createBody,name:"a".repeat(140000)}))).status).toBe(413);
    expect((await h.api(new Request(origin,{method:"POST",headers:{authorization:"Bearer synthetic","idempotency-key":key,"content-type":"application/json"},body:"{"}))).status).toBe(400);
    expect(h.makePort).not.toHaveBeenCalled();
  });
  it("rejects deadline/internal fields before any network or command",async()=>{
    const h=harness();const deadline=saveBody();deadline.content.fields.deadline.value="tomorrow";
    expect((await h.api(request("PUT",deadline),fixtureProjectId)).status).toBe(422);
    const nested=saveBody();nested.content.fields.deliverables.value=JSON.stringify([{deadline:"tomorrow"}]);
    expect((await h.api(request("PUT",nested),fixtureProjectId)).status).toBe(422);
    expect((await h.api(request("PUT",{...saveBody(),content:{...saveBody().content,internalNotes:"private"}}),fixtureProjectId)).status).toBe(400);
    expect(h.makePort).not.toHaveBeenCalled();
  });
  it("accepts an explicitly empty Brief base without inventing a latest revision",async()=>{
    const h=harness();const draft=saveBody();draft.expectedBriefRevisionId=null;
    expect((await h.api(request("PUT",draft),fixtureProjectId)).status).toBe(200);
    expect(h.port.rpc).toHaveBeenCalledWith("save_brief_draft",expect.objectContaining({p_expected_brief_revision_id:null}));
  });
  it.each([["40001",409,"reconcile"],["23505",409,"none"],["22023",422,"none"],["42501",403,"none"]])("preserves SQL rejection %s without retry/rebase",async(code,status,retry)=>{
    const h=harness();h.operation.mockResolvedValue({data:null,error:{code:String(code)}});
    const r=await h.api(request("PUT",saveBody()),fixtureProjectId);expect(r.status).toBe(status);
    expect((await r.json()).error).toMatchObject({code,retry,outcome:"rejected"});expect(h.operation).toHaveBeenCalledOnce();
  });
  it("maps PT409 Brief rejection to the existing conflict envelope without retry", async () => {
    const h = harness(); h.operation.mockResolvedValue({ data: null, error: { code: "PT409" } });
    const result = await h.api(request("PUT", saveBody()), fixtureProjectId);
    expect(result.status).toBe(409);
    expect((await result.json()).error).toMatchObject({ code: "40001", outcome: "rejected", retry: "reconcile" });
    expect(h.operation).toHaveBeenCalledOnce();
  });
  it.each(["transport","malformed-receipt"])("keeps %s mutation outcome uncertain",async mode=>{
    const h=harness();h.operation.mockImplementation(async()=>{if(mode==="transport") throw new Error("sensitive upstream detail");return {data:{},error:null};});
    const r=await h.api(request("PUT",saveBody()),fixtureProjectId);expect(r.status).toBe(503);
    const text=await r.text();expect(text).toContain('"outcome":"unknown"');expect(text).not.toContain("sensitive");expect(h.operation).toHaveBeenCalledOnce();
  });
  it.each(["revoke","signout","switch","transient"])("suppresses response after post-write %s and preserves unknown outcome",async mode=>{
    const h=harness("client_user");h.operation.mockImplementation(async()=>{
      if(mode==="revoke")h.revoke();else if(mode==="transient")vi.mocked(h.port.getUser).mockRejectedValue(new TestSessionError("ACCESS_UNVERIFIED"));else h.identity(mode==="signout"?null:"other");
      return {data:{revision_id:fixtureRevisionId,revision_number:2,project_revision:2},error:null};
    });
    const r=await h.api(request("PUT",saveBody()),fixtureProjectId);expect([401,403,503]).toContain(r.status);
    const value=await r.json();expect(value.data).toBeUndefined();expect(value.error.outcome).toBe("unknown");expect(value.error.retry).not.toBe("none");expect(h.operation).toHaveBeenCalledOnce();
  });
  it("does not leak unexpected internal content returned upstream",async()=>{
    const h=harness();const b=fixtureBrief();h.operation.mockResolvedValue({data:{...b,brief:{...b.brief,content:{...b.brief.content,internalNotes:"private-only"}}},error:null});
    const r=await h.api(request(),fixtureProjectId);expect(r.status).toBe(503);expect(await r.text()).not.toContain("private-only");
  });
  it("rechecks membership on each request rather than caching an authorised response",async()=>{
    const h=harness();expect((await h.api(request(),fixtureProjectId)).status).toBe(200);h.revoke();expect((await h.api(request(),fixtureProjectId)).status).toBe(403);expect(h.operation).toHaveBeenCalledOnce();
  });
});

describe("real SDK with in-memory fetch",()=>{
  it("verifies and forwards the same caller bearer through only the restricted schema with no redirect following",async()=>{
    const fetcher=vi.fn<typeof fetch>(async(input,init)=>new Response(JSON.stringify(String(input).includes("/auth/")?{id:"synthetic-user"}:{ok:true}),{status:200,headers:{"content-type":"application/json"}}));
    const port=bearerSessionPort(config,"synthetic-caller",fetcher);
    expect(await port.getUser()).toEqual({id:"synthetic-user"});await port.rpc("save_brief_draft",{});
    expect(fetcher).toHaveBeenCalledTimes(2);
    for(const [input,init] of fetcher.mock.calls){expect(new URL(String(input)).origin).toBe(config.url);expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic-caller");expect(init?.redirect).toBe("error");expect(init?.cache).toBe("no-store");}
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get("content-profile")).toBe("brisk_test_api");
    expect(()=>port.rpc("share_brief",{})).toThrow();expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each([false,true])("classifies SDK session_not_found before/after mutation (%s)",async afterWrite=>{
    let written=false;
    const h=harness("client_user");
    const fetcher:typeof fetch=async(input,init)=>{
      if(String(input).includes("/auth/")) return (!afterWrite||written)
        ? Response.json({error_code:"session_not_found",msg:"Session terminated"},{status:400})
        : Response.json({id:"synthetic-user"});
      const command=new URL(String(input)).pathname.split("/").at(-1)!;
      const reply=await h.port.rpc(command,JSON.parse(String(init?.body ?? "{}")));
      if(command==="save_brief_draft")written=true;
      return Response.json(reply.data);
    };
    const api=createHttpTestApi(config,(cfg,token)=>bearerSessionPort(cfg,token,fetcher));
    const result=await api(request("PUT",saveBody()),fixtureProjectId);
    expect(result.status).toBe(401);
    expect((await result.json()).error).toMatchObject({outcome:afterWrite?"unknown":"not_submitted",retry:afterWrite?"revalidate_then_same_request":"none"});
    expect(h.operation).toHaveBeenCalledTimes(afterWrite?1:0);
  });
  it("does not retry a failed RPC",async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>new Response("unavailable",{status:503}));
    await bearerSessionPort(config,"synthetic",fetcher).rpc("save_brief_draft",{});expect(fetcher).toHaveBeenCalledOnce();
  });
  it("keeps concurrent client bearer identities separate",async()=>{
    const tokens:string[]=[];const fetcher:typeof fetch=async(_input,init)=>{tokens.push(new Headers(init?.headers).get("authorization")!);return Response.json({id:tokens.at(-1)});};
    const a=bearerSessionPort(config,"caller-a",fetcher),b=bearerSessionPort(config,"caller-b",fetcher);
    const users=await Promise.all([a.getUser(),b.getUser()]);expect(users).toEqual([{id:"Bearer caller-a"},{id:"Bearer caller-b"}]);expect(tokens).toEqual(["Bearer caller-a","Bearer caller-b"]);
  });
  it.each([401,403,500])("maps Auth status %s without exposing upstream body",async status=>{
    const fetcher:typeof fetch=async()=>Response.json({msg:"private upstream detail"},{status});const port=bearerSessionPort(config,"synthetic",fetcher);
    if(status<500)expect(await port.getUser()).toBeNull();else await expect(port.getUser()).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  });
});
