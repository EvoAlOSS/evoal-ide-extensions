grammar GeneratorLanguage

import '../../base/langium/evoal-base-language'
import '../../base/langium/generator-types'

import '../../base/langium/types-types'

entry GeneratorModuleRule returns GeneratorModule:
    ModuleRule "{"
        (pipelines+=PipelineDefinitionRule )*
        body=BodyRule
    "}"  
;

PipelineDefinitionRule returns PipelineDefinition:
    'pipeline' name=StringOrId  '[' steps+=StepRule * ']'  
;

BodyRule returns Block:
    'begin'
        (statements+=StatementRule )*
    'end'  
;

StatementRule returns Statement:
    ForStatementRule | ApplyStatementRule | CallBuiltInFunctionRule 
;

ForStatementRule returns ForStatement:
    'for' var=NamedVariableRule  'in' range=RangeRule
    body=BodyRule   
;

NamedVariableRule returns NamedVariable:
    name=StringOrId  
;

RangeRule returns Range:
    CounterRangeRule | LiteralRangeRule 
;

LiteralRangeRule returns ValueRange:
    '[' elements+=ReadExpressionRule  (',' elements+=ReadExpressionRule  )* ']'  
;

CounterRangeRule returns CounterRange:
    '[' start=IntegerLiteralRule  'to' end=IntegerLiteralRule  'increment' 'by' increment=IntegerLiteralRule  ']'  
;

ApplyStatementRule returns ApplyStatement:
    'write' file=STRING  'with' count=LiteralRule  'samples' 'from' 'executing' '[' pipelines+=VariableReferenceRule  (',' pipelines+=VariableReferenceRule  )* ']' ';'  
;

CallBuiltInFunctionRule returns CallBuiltinFunction:
    definition=[FunctionDefinition:QualifiedName ] '(' (parameters+=ExpressionRule  (',' parameters+=ExpressionRule  )* )? ')' ';'  
;
