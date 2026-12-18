// Check the original string before URL normalisation. Browsers can silently
// strip control characters or reinterpret backslashes and extra slashes.
export function isHttpsLink(value:unknown):value is string{
  if(typeof value!=='string'||!/^https:\/\/[^/?#]/i.test(value)||
     /[\s\\<>"\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(value))return false
  const authority=value.slice(8).split(/[/?#]/,1)[0]
  if(/[@%^|]/.test(authority))return false
  try{
    const url=new URL(value)
    return url.protocol==='https:'&&!!url.hostname&&url.port!=='0'&&!url.username&&!url.password
  }catch{return false}
}

export function isMaterialLink(value:unknown):value is string{
  return isHttpsLink(value)||(typeof value==='string'&&/^\/api\/v1\/catalog\/dev-\d+$/.test(value))
}

export function isProjectLink(value:unknown):value is string{
  return isHttpsLink(value)&&/^(?:github\.com|gitverse\.ru|gitlab\.com)(?:\/[A-Za-z0-9_.-]+){2,6}\/?$/.test(value.slice(8))&&
    !value.split('/').some(part=>part==='.'||part==='..')
}
