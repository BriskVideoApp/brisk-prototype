import { describe, expect, it, vi } from "vitest";
import { createTestSession, supabaseSessionPort, type TestSessionPort, type TestSdkClient } from "./test-session";
const user="synthetic-user",studio="studio",client="client",project="project";
function harness(side: "studio"|"client"|"freelancer"="studio") {
 let identity: string|null=user,active=true;
 let listener!: Parameters<TestSessionPort["onIdentityChange"]>[0];
 const lookup=vi.fn(async()=>identity ? {id:identity}:null);
 const operation=vi.fn(async()=>({data:{saved:true},error:null}));
 const rpc=vi.fn(async(cmd:string):Promise<{data:unknown;error:{code?:string}|null}>=>{
  if(cmd==="read_session_access")return {data:{user_id:user,studio_memberships:active?[{studio_id:studio,access_level:"studio_staff"}]:[]},error:null};
  if(cmd==="read_project_access")return {data:active?{user_id:user,studio_id:studio,client_company_id:client,project_id:project,side}:null,error:null};
  return operation();
 });
 const invalidate=vi.fn();
 const session=createTestSession({getUser:lookup,rpc,onIdentityChange(cb){listener=cb;return vi.fn()}},invalidate,user);
 return {session,lookup,rpc,operation,invalidate,open:()=>side==="studio"?session.openStudio(studio):session.openProject(studio,client,project),
  revoke(){active=false},change(next:string|null){identity=next;listener(next,next===null?"SIGNED_OUT":"SIGNED_IN")},silentChange(){identity="other-user"}};
}
describe("temporary access verification suspension",()=>{
 it.each(["studio","client","freelancer"] as const)("blocks %s operations until explicit same-identity revalidation",async(side)=>{
  const h=harness(side),scope=await h.open();h.rpc.mockClear();h.lookup.mockRejectedValueOnce(new Error("temporary lookup failure"));
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.invalidate).not.toHaveBeenCalled();expect(h.operation).not.toHaveBeenCalled();
  const lookups=h.lookup.mock.calls.length;
  await expect(scope.briefRpc("read_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.lookup).toHaveBeenCalledTimes(lookups);expect(h.rpc).not.toHaveBeenCalled();
  await scope.revalidate();await scope.briefRpc("save_brief_draft",{p_project_id:project});
  expect(h.operation).toHaveBeenCalledOnce();expect(h.invalidate).not.toHaveBeenCalled();
 });
 it.each(["revoked","changed","signed-out"])("never resumes held work after %s access",async(reason)=>{
  const h=harness("client"),scope=await h.open();h.lookup.mockRejectedValueOnce(new Error("temporary"));
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  if(reason==="revoked")h.revoke();else if(reason==="changed")h.silentChange();else h.change(null);
  await expect(scope.revalidate()).rejects.toMatchObject({code:reason==="revoked"?"42501":"SESSION_CHANGED"});
  expect(h.invalidate).toHaveBeenCalled();expect(h.operation).not.toHaveBeenCalled();
 });
 it("does not deliver a post-write response when the final identity check is unavailable",async()=>{
  const h=harness(),scope=await h.open();
  h.operation.mockImplementationOnce(async()=>{h.lookup.mockRejectedValueOnce(new Error("Auth unavailable"));return {data:{saved:true},error:null}});
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.operation).toHaveBeenCalledOnce();expect(h.invalidate).not.toHaveBeenCalled();
  await scope.revalidate();expect(h.operation).toHaveBeenCalledOnce();
 });
 it("also suspends on unavailable membership verification",async()=>{
  const h=harness(),scope=await h.open();h.rpc.mockRejectedValueOnce(new Error("membership service unavailable"));
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.operation).not.toHaveBeenCalled();expect(h.invalidate).not.toHaveBeenCalled();
  await scope.revalidate();
 });
 it.each(["57014", "PGRST002"])("suspends a membership-read %s failure before a write",async(code)=>{
  const h=harness(),scope=await h.open();h.rpc.mockResolvedValueOnce({data:null,error:{code}});
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.operation).not.toHaveBeenCalled();expect(h.invalidate).not.toHaveBeenCalled();await scope.revalidate();
 });
 it.each(["57014", "PGRST002"])("does not misclassify a post-write authority-read %s as a rejected write",async(code)=>{
  const h=harness("client"),scope=await h.open();
  h.operation.mockImplementationOnce(async()=>{h.rpc.mockResolvedValueOnce({data:null,error:{code}});return {data:{saved:true},error:null}});
  await expect(scope.briefRpc("save_brief_draft",{p_project_id:project})).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
  expect(h.operation).toHaveBeenCalledOnce();expect(h.invalidate).not.toHaveBeenCalled();
  await scope.revalidate();expect(h.operation).toHaveBeenCalledOnce();
 });
 it("does not equate a malformed share target with loss of the Studio membership",async()=>{
  const h=harness(),scope=await h.open();
  h.rpc.mockResolvedValueOnce({data:{user_id:user,studio_memberships:[{studio_id:studio,access_level:"studio_staff"}]},error:null});
  h.rpc.mockResolvedValueOnce({data:null,error:{code:"42501"}});
  await expect(scope.workflowRpc("share_brief",{p_project_id:project})).rejects.toMatchObject({code:"42501"});
  expect(h.invalidate).not.toHaveBeenCalled();
 });
});
describe("Auth adapter outcomes",()=>{
 it.each([{name:"AuthRetryableFetchError",status:0},{name:"AuthApiError",status:503},{name:"AuthApiError",status:429}])("retains uncertain lookup %j",async(error)=>{
  const port=supabaseSessionPort({auth:{getUser:async()=>({data:{user:null},error})}} as unknown as TestSdkClient);
  await expect(port.getUser()).rejects.toMatchObject({code:"ACCESS_UNVERIFIED"});
 });
 it.each([{name:"AuthApiError",status:401},{name:"AuthSessionMissingError",status:400},{name:"AuthApiError",status:400,code:"session_not_found"}])("reports confirmed absence %j",async(error)=>{
  const port=supabaseSessionPort({auth:{getUser:async()=>({data:{user:null},error})}} as unknown as TestSdkClient);
  await expect(port.getUser()).resolves.toBeNull();
 });
});
