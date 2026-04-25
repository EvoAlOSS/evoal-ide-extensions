grammar BaseLanguage

import 'Terminals'
import 'model-types'
import 'types-types'
import 'expression-types'
import 'generator-types'
import 'execution-types'

entry ExpressionRule returns Expression:
    OrExpressionRule 
;

OrExpressionRule returns OrExpression:
    subExpressions += XorExpressionRule  ("OR" subExpressions += XorExpressionRule  )*  
;

XorExpressionRule returns XorExpression:
    subExpressions += AndExpressionRule  ("XOR" subExpressions += AndExpressionRule  )*  
;

AndExpressionRule returns AndExpression:
    subExpressions += NotExpressionRule  ("AND" subExpressions += NotExpressionRule  )*  
;

NotExpressionRule returns NotExpression:
    (negated?="!" )? operand = ComparisonExpressionRule   
;

ComparisonExpressionRule returns ComparisonExpression:
    leftOperand = AddOrSubtractExpressionRule (comparison += PartialComparisonExpressionRule )*  
;

PartialComparisonExpressionRule returns PartialComparisonExpression:
    operator = ComparisonOperator subExpression = AddOrSubtractExpressionRule   
;

ComparisonOperator returns ComparisonOperator:
    ComparisonOperator_GreaterThan
    | ComparisonOperator_GreaterEqual
    | ComparisonOperator_Equal
    | ComparisonOperator_Unequal
    | ComparisonOperator_LessEqual
    | ComparisonOperator_LessThan
;

ComparisonOperator_GreaterThan returns ComparisonOperator_GreaterThan: '>' ;
ComparisonOperator_GreaterEqual returns string: '>=' ;
ComparisonOperator_Equal returns string: '=' ;
ComparisonOperator_Unequal returns string: '!=' ;
ComparisonOperator_LessEqual returns string: '<=' ;
ComparisonOperator_LessThan returns string: '<' ;

AddOrSubtractExpressionRule returns AddOrSubtractExpression:
    leftOperand = MultiplyDivideModuloExpressionRule  (operators += AddOrSubtractOperator operands += MultiplyDivideModuloExpressionRule  )*  
;

AddOrSubtractOperator returns AddOrSubtractOperator:
    AddOrSubtractOperator_Add
    | AddOrSubtractOperator_Subtract
;
AddOrSubtractOperator_Add returns AddOrSubtractOperator_Add: '+' ;
AddOrSubtractOperator_Subtract returns AddOrSubtractOperator_Subtract: '-' ;

MultiplyDivideModuloExpressionRule returns MultiplyDivideModuloExpression:
    leftOperand = PowerOfExpressionRule (operators += MultiplyDivideModuloOperator operands += PowerOfExpressionRule  )*  
;

MultiplyDivideModuloOperator returns MultiplyDivideModuloOperator:
    MultiplyDivideModuloOperator_Multiply
    | MultiplyDivideModuloOperator_Divide
    | MultiplyDivideModuloOperator_Modulo
;
MultiplyDivideModuloOperator_Multiply returns MultiplyDivideModuloOperator_Multiply: '*' ;
MultiplyDivideModuloOperator_Divide returns MultiplyDivideModuloOperator_Divide: "/" ;
MultiplyDivideModuloOperator_Modulo returns MultiplyDivideModuloOperator_Modulo: '%' ;

PowerOfExpressionRule returns PowerOfExpression:
    leftOperand = UnaryAddOrSubtractExpressionRule  ('^' rightOperand = PowerOfExpressionRule  )?  
;

UnaryAddOrSubtractExpressionRule returns UnaryAddOrSubtractExpression:
    (operators += AddOrSubtractOperator)* subExpression = ReadExpressionRule   
;

ReadExpressionRule returns ReadExpression:
    ListRule
    | CallRule
    | LiteralRule
    | ParanthesesRule
    | ReferenceRule 
;

ListRule returns List:
    '[' (values += ReadExpressionRule  (',' values += ReadExpressionRule)* )? ']'  
;

ParanthesesRule returns Parantheses:
    '(' subExpression=ExpressionRule  ')'  
;

CallRule returns Call:
    function=[FunctionDefinition:QualifiedName ] '(' (parameters+=ExpressionRule  (',' parameters+=ExpressionRule  )* )? ')'  
;

ReferenceRule returns ConstantExpression:
    ValuelDefinitionReferenceRule
    | AttributeReferenceRule
    | TypeDefinitionReferenceRule 
    | VariableReferenceRule
    
;

SelfReferenceRule returns SelfReference:
	{SelfReference} 'self' | 'value'
;


VariableReferenceRule returns VariableReference:
    variable=[NamedVariable:StringOrId ] 
;

ValuelDefinitionReferenceRule returns ValueDefinitionReference:
    definition = [ValueDefinition:QualifiedName ] 
;

TypeDefinitionReferenceRule returns TypeDefinitionReference:
    BaseDataReferenceRule
    | StructuredDataDescriptionReferenceRule 
;

BaseDataReferenceRule returns TypeDefinitionReference:
    'data' definition=[BaseDataDescription:QualifiedName ]  
;

StructuredDataDescriptionReferenceRule returns TypeDefinitionReference:
    'instance' definition=[StructuredDataDescription:QualifiedName ]  
;

LiteralRule returns Literal:
    NumberLiteralRule
    | StringLiteralRule
    | BooleanLiteralRule
    | InstanceLiteralRule
    | StepRule 
;

InstanceLiteralRule returns Instance:
    definition=[ClassDefinition:QualifiedName ] '{' attributes+=AttributeRule * '}'  
;

AttributeRule returns Attribute:
    definition=[AttributeDefinition:StringOrId ] ':=' value=ExpressionRule  ';'  
;

NumberLiteralRule returns NumberLiteral:
    RealLiteralRule | IntegerLiteralRule 
;

RealLiteralRule returns RealLiteral:
    literal=DOUBLE  (factor=FactorRule )?  
;

IntegerLiteralRule returns IntegerLiteral:
    literal=INT  (factor=FactorRule )?  
;

StringLiteralRule returns StringLiteral:
    literal=STRING  
;

FactorRule returns Factor:
    FactorRule_Yotta
    | FactorRule_Zetta
    | FactorRule_Exa
    | FactorRule_Peta
    | FactorRule_Tera
    | FactorRule_Giga
    | FactorRule_Mega
    | FactorRule_Kilo
    | FactorRule_Hecto
    | FactorRule_Deka
    | FactorRule_Deci
    | FactorRule_Centi
    | FactorRule_Milli
    | FactorRule_Micro
    | FactorRule_Nano
    | FactorRule_Piko
    | FactorRule_Femto
    | FactorRule_Atto
    | FactorRule_Zepto
    | FactorRule_Yocto
;

FactorRule_Yotta returns Factor_Yotta: 'Y' ;
FactorRule_Zetta returns Factor_Zetta: 'Z' ;
FactorRule_Exa returns Factor_Exa: 'E' ;
FactorRule_Peta returns Factor_Peta: 'P' ;
FactorRule_Tera returns Factor_Tera: 'T' ;
FactorRule_Giga returns Factor_Giga: 'G' ;
FactorRule_Mega returns Factor_Mega: 'M' ;
FactorRule_Kilo returns Factor_Kilo: 'k' ;
FactorRule_Hecto returns Factor_Hecto: 'h' ;
FactorRule_Deka returns Factor_Deka: 'da' ;
FactorRule_Deci returns Factor_Deci: 'd' ;
FactorRule_Centi returns Factor_Centi: 'c' ;
FactorRule_Milli returns Factor_Milli: 'm' ;
FactorRule_Micro returns Factor_Micro: 'µ' ;
FactorRule_Nano returns Factor_Nano: 'n' ;
FactorRule_Piko returns Factor_Piko: 'p' ;
FactorRule_Femto returns Factor_Femto: 'f' ;
FactorRule_Atto returns Factor_Atto: 'a' ;
FactorRule_Zepto returns Factor_Zepto: 'z' ;
FactorRule_Yocto returns Factor_Yocto: 'y' ;

BooleanLiteralRule returns BooleanLiteral:
    {BooleanLiteral} (literal?='true'  | 'false' ) 
;

ClassDefinitionRule returns ClassDefinition:
    (constraints+=ConstraintRule )*
    (abstract?='abstract' )? 'type' name=StringOrId  ('extends' superType=[ClassDefinition:QualifiedName ] )? '{'
        attributes+=AttributeDefinitionRule*
    '}'  
;

ConstraintRule returns Instance:
    '@' InstanceLiteralRule  
;

AttributeDefinitionRule returns AttributeDefinition:
    (constraints+=ConstraintRule )* name=StringOrId  ':' (optional?='optional' )? ^type=TypeRule  (':=' initialisation=ExpressionRule  )? ';'  
;

TypeRule returns Type:
    ArrayTypeRule
    | BaseTypeRule
    | TypeReferenceRule
    | EnumReferenceRule
    | ExpressionTypeRule
    | LiteralTypeRule
    | DataTypeRule 
;

BaseTypeRule returns BaseType:
    StringTypeRule
    | IntTypeRule
    | RealTypeRule
    | BooleanTypeRule
    | VoidTypeRule 
;

EnumReferenceRule returns DefinitionReference:
    'enum' definition=[EnumDefinition:QualifiedName ]  
;

TypeReferenceRule returns DefinitionReference:
    'instance' definition=[ClassDefinition:QualifiedName ]  
;

AttributeReferenceRule returns AttributeReference:
    self = SelfReferenceRule

    ('.' chain += ValuelDefinitionReferenceRule)*
;
LiteralTypeRule returns LiteralType:
    {LiteralType} 'literal'  
;

DataTypeRule returns DataType:
    {DataType} 'data'  
;

StringTypeRule returns StringType:
    {StringType} 'string'  
;

ExpressionTypeRule returns ExpressionType:
    {ExpressionType} 'expression'  
;

IntTypeRule returns IntType:
    {IntType} 'int'  
;

RealTypeRule returns RealType:
    {RealType} 'real'  
;

BooleanTypeRule returns BooleanType:
    {BooleanType} 'boolean'  
;

VoidTypeRule returns VoidType:
    {VoidType} 'void'  
;

ArrayTypeRule returns ArrayType:
    'array' elements=TypeRule   
;

FunctionDefinitionRule returns FunctionDefinition:
    'def' ^type=TypeRule  name=StringOrId  '(' (parameters+=ParameterRule  (',' parameters+=ParameterRule  )* )? ')' ';'  
;

ConstantDefinitionRule returns ConstantDefinition:
    'const' ^type=TypeRule  name=StringOrId  ':=' value=ExpressionRule  ';'  
;

ParameterRule returns Parameter:
    ^type=TypeRule  name=StringOrId   
;

ImportRule returns Import:
    'import' language=STRING  'from' importedNamespace=QualifiedName  ";"  
;

StepRule returns Step:
    ConcreteStepRule | PipelineStepRule 
;

ConcreteStepRule returns ConcreteStep:
    'step' '{' 'component' instance=InstanceLiteralRule  ('reads' '[' (reads+=BaseDataReferenceRule  (',' reads+=BaseDataReferenceRule  )* )? ']' ';' )? ('writes' '[' (writes+=BaseDataReferenceRule  (',' writes+=BaseDataReferenceRule  )* )? ']' ';' )? '}'  
;

PipelineStepRule returns PipelineStep:
    'pipeline' definition=[PipelineDefinition:QualifiedName ]
;

QualifiedName returns string:
    StringOrId ('.' StringOrId )*  
;

EnumLiteralRule returns EnumLiteralDefinition:
    name=StringOrId
;

StringOrId returns string:
    QUOTED_ID | ID 
;

fragment ModuleRule:
    (imports+=ImportRule )* "module" name=QualifiedName 
;
