import {parseExpression} from '@babel/parser'

type Value=string|boolean|null
type Predicate=(phase:string,approved:boolean)=>Value

// Whitelist every branch before evaluating any case. No host access, calls,
// implicit coercions, imports, property access or executing generated source.
function build(node:any,publish:boolean,depth=0):Predicate {
  if(!node||depth>48)throw Error('depth')
  const sub=(child:any)=>build(child,publish,depth+1)
  switch(node.type){
    case 'Identifier':
      if(node.name==='phase')return p=>p
      if(publish&&node.name==='approved')return (_,a)=>a
      break
    case 'NullLiteral':return ()=>null
    case 'StringLiteral':
    case 'BooleanLiteral':return ()=>node.value
    case 'UnaryExpression':
      if(node.operator==='!'){
        const fn=sub(node.argument)
        return (p,a)=>!fn(p,a)
      }
      break
    case 'ConditionalExpression':{
      const test=sub(node.test),yes=sub(node.consequent),no=sub(node.alternate)
      return (p,a)=>test(p,a)?yes(p,a):no(p,a)
    }
    case 'BinaryExpression':
    case 'LogicalExpression':{
      const l=sub(node.left),r=sub(node.right)
      switch(node.operator){
        case '===':return (p,a)=>l(p,a)===r(p,a)
        case '!==':return (p,a)=>l(p,a)!==r(p,a)
        case '&&':return (p,a)=>l(p,a)&&r(p,a)
        case '||':return (p,a)=>l(p,a)||r(p,a)
      }
    }
  }
  throw Error('unsupported syntax')
}
export function predicate(source:string,publish:boolean):Predicate|undefined {
  if(!source.trim()||source.length>1600)return
  try{
    const ast=parseExpression(source,{sourceType:'script'})
    if(ast.comments?.length)return
    return build(ast,publish)
  }catch{return}
}
