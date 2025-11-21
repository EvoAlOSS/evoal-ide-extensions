grammar MachineLearningLanguage
import 'evoal-base-language'
import 'model-types'

entry MachineLearningModuleRule returns MachineLearningModule:
    (imports+=ImportRule )* "module" name=QualifiedName  "{" (definitions+=SurrogateDefinitionRule )* (statements+=StatementRule )* "}"  
;

SurrogateDefinitionRule returns SurrogateDefinition:
    "prediction" name=StringOrId  "maps" inputs+=[DataDescription:QualifiedName ] ("," inputs+=[DataDescription:QualifiedName ] )* "to" outputs+=[DataDescription:QualifiedName ] ("," outputs+=[DataDescription:QualifiedName ] )* "using" (layers+=SurrogateLayerDefinitionRule )+  
;

SurrogateLayerDefinitionRule returns SurrogateLayerDefinition:
    "layer" name=StringOrId  "with" (functions+=PartialSurrogateFunctionDefinitionRule )+  
;

PartialSurrogateFunctionDefinitionRule returns PartialSurrogateFunctionDefinition:
    "function" definition=[TypeDefinition:QualifiedName ] "mapping" inputs+=[DataDescription:QualifiedName ] ("," inputs+=[DataDescription:QualifiedName ] )* "to" outputs+=[DataDescription:QualifiedName ] ("," outputs+=[DataDescription:QualifiedName ] )* ("with" "parameters" attributes+=AttributeRule + )?  
;

PredictStatementRule returns PredictStatement:
    "predict" surrogate=[SurrogateDefinition:QualifiedName ] 'from' trainingData=STRING  ('and' 'measure' (statements+=CallStatementRule )* 'end' )? 'and' 'store' 'to' modelFilename=STRING   
;

StatementRule returns Statement:
    CallStatementRule | ForStatementRule | PredictStatementRule 
;

ForStatementRule returns ForStatement:
    'for' name=ID  'in' range=RangeRule  'loop' (statements+=StatementRule )* 'end'  
;

RangeRule returns Range:
    CounterRangeRule | LiteralRangeRule 
;

CounterRangeRule returns CounterRange:
    '[' start=IntegerLiteralRule  'to' end=IntegerLiteralRule  ']'  
;

LiteralRangeRule returns LiteralRange:
    '[' elements+=BaseLiteralRule  (',' elements+=BaseLiteralRule  )* ']'  
;

BlockStatementRule returns BlockStatement:
    {BlockStatement} 'begin' (statements+=StatementRule )* 'end'  
;

CallStatementRule returns CallStatement:
    call=CallRule  ';'  
;